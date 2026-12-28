"""Run in GitHub Actions or locally; never in a Vercel function."""
import os,sys,time,tarfile,tempfile,datetime,io,re
from pathlib import PurePosixPath
from urllib.parse import urlsplit,unquote
import requests,boto3,fitz,pyarrow.parquet as pq
from botocore import UNSIGNED
from botocore.config import Config
from dotenv import load_dotenv
from core import relevant,sparse,chunks,digest,point_id
load_dotenv()
BUCKET="indian-high-court-judgments"
COURT="27_1"
GEMINI=bool(os.getenv("GEMINI_API_KEY"))
UPSTASH=bool(os.getenv("UPSTASH_VECTOR_REST_URL"))
COLLECTION=os.getenv("QDRANT_COLLECTION") or ("lexdocket_mva_bhc_gemini_v1" if GEMINI else "lexdocket_mva_bhc_v1")
LIMIT=int(os.getenv("MAX_INDEX_POINTS","75000"))
MAX_MINUTES=int(os.getenv("WORKER_MINUTES","40"))
OCR=os.getenv("ENABLE_OCR","1")=="1"
S=requests.Session()
gemini_next_batch=0.0
def must(name):
    val=os.getenv(name)
    if not val: raise RuntimeError("Missing "+name)
    return val
def request(method,url,headers=None,body=None,params=None,timeout=60):
    r=S.request(method,url,headers=headers,json=body,params=params,timeout=timeout)
    if not r.ok: raise RuntimeError(f"HTTP {r.status_code} from {urlsplit(url).netloc}")
    return r.json() if r.content else None
def db(path,method="GET",body=None,params=None,prefer="return=representation"):
    key=must("SUPABASE_SERVICE_ROLE_KEY")
    return request(method,must("SUPABASE_URL").rstrip("/")+"/rest/v1/"+path,{"apikey":key,"Authorization":"Bearer "+key,"Prefer":prefer},body,params)
def q(path="",method="GET",body=None):
    return request(method,must("QDRANT_URL").rstrip("/")+"/collections/"+COLLECTION+path,{"api-key":must("QDRANT_API_KEY")},body)
def upstash(path,method="GET",body=None):
    return request(method,must("UPSTASH_VECTOR_REST_URL").rstrip("/")+path,{"Authorization":"Bearer "+must("UPSTASH_VECTOR_REST_TOKEN")},body)["result"]
def ai(inputs,title):
    if GEMINI:
        global gemini_next_batch
        model="models/gemini-embedding-2"
        batch=[{"model":model,"content":{"parts":[{"text":f"title: {title} | text: {text}"}]},"outputDimensionality":512} for text in inputs]
        endpoint="https://generativelanguage.googleapis.com/v1beta/"+model+":batchEmbedContents"
        for attempt in range(3):
            time.sleep(max(0,gemini_next_batch-time.monotonic()))
            # Each document in a batch counts toward the embedding request quota.
            gemini_next_batch=time.monotonic()+len(inputs)*60/75
            response=S.post(endpoint,headers={"x-goog-api-key":must("GEMINI_API_KEY")},json={"requests":batch},timeout=60)
            if response.status_code!=429: break
            if attempt==2: raise Pause("Gemini embedding quota exceeded; resume after it resets.")
            details=response.json().get("error",{}).get("details",[])
            delays=[float(entry["retryDelay"][:-1]) for entry in details if re.fullmatch(r"\d+(\.\d+)?s",entry.get("retryDelay",""))]
            if not delays or max(delays)>60: raise Pause("Gemini embedding quota exceeded; resume after it resets.")
            gemini_next_batch=max(gemini_next_batch,time.monotonic()+max(delays)+1)
        if not response.ok: raise RuntimeError(f"HTTP {response.status_code} from Gemini embeddings")
        data=response.json()
        vectors=[entry["values"] for entry in data["embeddings"]]
        if len(vectors)!=len(inputs) or any(len(vector)!=512 for vector in vectors):
            raise RuntimeError("Gemini returned invalid document embeddings")
        return vectors
    data=request("POST","https://api.openai.com/v1/embeddings",{"Authorization":"Bearer "+must("OPENAI_API_KEY")},{"model":"text-embedding-3-small","dimensions":512,"input":inputs})
    return [x["embedding"] for x in sorted(data["data"],key=lambda x:x["index"])]
def iso():return datetime.datetime.now(datetime.timezone.utc).isoformat()
def lease():return (datetime.datetime.now(datetime.timezone.utc)+datetime.timedelta(minutes=15)).isoformat()
def check_collection():
    if UPSTASH:
        info=upstash("/info")
        if not GEMINI or info["dimension"]!=512 or info["similarityFunction"]!="COSINE":
            raise RuntimeError("Upstash requires Gemini and a 512-dimensional cosine index")
        return
    response=S.get(must("QDRANT_URL").rstrip("/")+"/collections/"+COLLECTION,headers={"api-key":must("QDRANT_API_KEY")},timeout=30)
    if response.status_code==404:
        q("","PUT",{"vectors":{"dense":{"size":512,"distance":"Cosine","on_disk":True}},"sparse_vectors":{"lexical":{"index":{"on_disk":True}}},"on_disk_payload":True,"hnsw_config":{"on_disk":True}})
        for field,typ in [("scope","keyword"),("doc_id","keyword"),("version","keyword"),("type","keyword"),("bench","keyword"),("decision_year","integer")]:
            q("/index?wait=true","PUT",{"field_name":field,"field_schema":typ})
    else:
        response.raise_for_status()
        if "decision_year" not in response.json()["result"].get("payload_schema",{}):
            q("/index?wait=true","PUT",{"field_name":"decision_year","field_schema":"integer"})
def patch(job,**kw):
    db("jobs","PATCH",dict(kw,updated_at=iso()),{"id":"eq."+str(job["id"])});job.update(kw)
def heartbeat(job):
    row=db("jobs",params={"id":"eq."+str(job["id"]),"select":"cancel_requested,status"})[0]
    if row["cancel_requested"] or row["status"]!="running":raise Cancelled()
    patch(job,lease_until=lease())
def review(key,reason):
    db("review","POST",{"source_key":key,"reason":reason[:500],"status":"pending","updated_at":iso()},params={"on_conflict":"source_key"},prefer="resolution=merge-duplicates,return=minimal")
def checkpoint(key,etag,cursor,complete=False):
    db("archives","POST",{"key":key,"etag":etag,"cursor":cursor,"complete":complete,"updated_at":iso()},params={"on_conflict":"key"},prefer="resolution=merge-duplicates,return=minimal")
class Pause(Exception):pass
class Cancelled(Exception):pass
def archive_checkpoint_key(key):
    if UPSTASH: return "upstash-gemini:"+key
    if GEMINI: return COLLECTION+":"+key
    return key
def extract(data):
    pages=[];failed=False
    with fitz.open(stream=data,filetype="pdf") as doc:
        if doc.needs_pass:raise ValueError("Password protected PDF")
        for page in doc:
            text=page.get_text()
            if len(text.strip())<40 and OCR:
                try:text=page.get_text(textpage=page.get_textpage_ocr(language="eng+hin+mar",dpi=150,full=True))
                except Exception:failed=True
            if len(text.strip())<40:failed=True
            pages.append(text)
    return pages,failed
def index_doc(data,pages,meta,job):
    doc=meta["doc_id"];version=digest(data)
    # Check exact version and point count; a partially completed write is retried.
    selector={"must":[{"key":"doc_id","match":{"value":doc}},{"key":"version","match":{"value":version}}]}
    pieces=list(chunks(pages))
    if UPSTASH:
        return index_upstash(pieces,meta,version,job)
    existing=q("/points/count","POST",{"filter":selector,"exact":True})["result"]["count"]
    if not pieces:return 0
    total=q("/points/count","POST",{"exact":True})["result"]["count"]
    if total+max(0,len(pieces)-existing)>LIMIT:raise Pause("Configured vector point budget reached; increase only after checking capacity.")
    if existing!=len(pieces):
        batch_size=20 if GEMINI else 32
        for start in range(0,len(pieces),batch_size):
            heartbeat(job)
            batch=pieces[start:start+batch_size]; vectors=ai([p[1] for p in batch],meta["title"])
            points=[{"id":point_id(doc,version,start+i),"vector":{"dense":v,"lexical":sparse(meta["title"]+" "+text)},"payload":dict(meta,version=version,page=page,text=text,scope="mva_bhc")} for i,((page,text),v) in enumerate(zip(batch,vectors))]
            q("/points?wait=true","PUT",{"points":points})
    q("/points/delete?wait=true","POST",{"filter":{"must":[{"key":"doc_id","match":{"value":doc}}],"must_not":[{"key":"version","match":{"value":version}}]}})
    return max(0,len(pieces)-existing)
def index_upstash(pieces,meta,version,job):
    if not pieces: return 0
    doc=meta["doc_id"]
    ids=[point_id(doc,version,i) for i in range(len(pieces))]
    missing=[]
    for start in range(0,len(ids),100):
        batch_ids=ids[start:start+100]
        found=upstash("/fetch","POST",{"ids":batch_ids})
        existing={point["id"] for point in found if point}
        missing.extend(index for index in range(start,start+len(batch_ids)) if ids[index] not in existing)
    if missing:
        info=upstash("/info")
        if info["vectorCount"]+info["pendingVectorCount"]+len(missing)>LIMIT:
            raise Pause("Configured vector point budget reached; increase only after checking capacity.")
        for start in range(0,len(missing),20):
            heartbeat(job)
            batch=missing[start:start+20]
            vectors=ai([pieces[index][1] for index in batch],meta["title"])
            points=[]
            for index,vector in zip(batch,vectors):
                page,text=pieces[index]
                points.append({"id":ids[index],"vector":vector,"metadata":dict(meta,version=version,page=page,text=text,scope="mva_bhc")})
            upstash("/upsert","POST",points)
    upstash("/delete","DELETE",{"filter":f"doc_id = '{doc}' AND version != '{version}'"})
    return len(missing)
def s3():
    return boto3.client("s3",region_name="ap-south-1",config=Config(signature_version=UNSIGNED,connect_timeout=20,read_timeout=60,retries={"max_attempts":4}))
def archives(client,year):
    prefix=f"data/tar/year={year}/court={COURT}/"
    for page in client.get_paginator("list_objects_v2").paginate(Bucket=BUCKET,Prefix=prefix):
        for obj in page.get("Contents",[]):
            if obj["Key"].endswith(".tar"):yield obj
def metadata(client,year,bench):
    path=f"metadata/parquet/year={year}/court={COURT}/bench={bench}/metadata.parquet"
    try:
        raw=client.get_object(Bucket=BUCKET,Key=path)["Body"].read()
        rows=pq.read_table(io.BytesIO(raw)).to_pylist()
    except Exception:
        print("Metadata unavailable for",year,bench,flush=True);return {}
    result={}
    for row in rows:
        link=str(row.get("pdf_link") or "")
        filename=PurePosixPath(unquote(urlsplit(link).path)).name
        if filename:result[filename]=row
    return result
def get_meta(row,filename,year,bench,key):
    def val(k):return str(row.get(k) or "")[:500]
    cnr=val("cnr");date=val("decision_date");order=val("order_number")
    # Prefer canonical identity when all three metadata fields exist; otherwise use PDF key.
    identity=digest(("|".join([cnr,date,order]) if cnr and date and order else key).encode())
    return {"doc_id":identity,"type":"case","court":"Bombay High Court","court_code":COURT,"year":year,"bench":bench,"title":val("title") or filename,"cnr":cnr,"date":date,"order_number":order,"judge":val("judge"),"source_key":key}
def decision_date(value):
    value=re.sub(r"(?<=\d)(?:st|nd|rd|th)\b|,", "", str(value).strip(), flags=re.I)
    value=" ".join(value.split())
    for fmt in ("%Y-%m-%d","%Y-%m-%d %H:%M:%S","%d/%m/%Y","%d-%m-%Y","%d.%m.%Y","%d %B %Y","%B %d %Y","%d %b %Y","%b %d %Y"):
        try: return datetime.datetime.strptime(value,fmt).date()
        except ValueError: continue
    return None
def set_decision_date(meta,pages):
    date=decision_date(meta["date"])
    if not date:
        header=" ".join(" ".join(pages[:2]).split())
        day=r"\d{1,2}(?:st|nd|rd|th)?"
        date_pattern=rf"(?:{day}\s+[A-Za-z]+\s*,?\s*\d{{4}}|[A-Za-z]+\s+{day}\s*,?\s*\d{{4}}|\d{{1,2}}[./-]\d{{1,2}}[./-]\d{{4}})"
        match=re.search(rf"\b(?:Dated|Date\s+of\s+(?:judgment|pronouncement)|Pronounced\s+on)\s*[:\-—]*\s*({date_pattern})",header,re.I)
        if match: date=decision_date(match[1])
    meta["date"]=date.isoformat() if date else ""
    if date: meta["decision_year"]=date.year
def run():
    jobs=db("rpc/claim_job","POST",{})
    if not jobs:print("No queued ingestion job.");return
    job=jobs[0];start=time.monotonic()
    try:
        check_collection();heartbeat(job);client=s3();cache={}
        for year in range(job["from_year"],job["to_year"]+1):
            for obj in sorted(archives(client,year),key=lambda archive: archive["Size"]):
                heartbeat(job)
                if time.monotonic()-start>MAX_MINUTES*60:raise Pause("Worker time budget reached. Resume to continue.")
                key=obj["Key"];etag=obj["ETag"];archive_key=archive_checkpoint_key(key);old=db("archives",params={"key":"eq."+archive_key,"select":"*"})
                if old and old[0]["etag"]==etag and old[0]["complete"]:continue
                cursor=old[0]["cursor"] if old and old[0]["etag"]==etag else 0
                bench=re.search(r"/bench=([\w-]+)/",key)
                if not bench:raise RuntimeError("Unexpected archive partition")
                bench=bench.group(1);partition=(year,bench)
                if partition not in cache:
                    cache={partition:metadata(client,year,bench)}
                    if not cache[partition]:review(f"metadata/parquet/year={year}/court={COURT}/bench={bench}/metadata.parquet","Metadata unavailable; matched documents use PDF filenames until metadata is restored.")
                patch(job,message=f"Scanning {year} / {bench} — {PurePosixPath(key).name}")
                with tempfile.TemporaryFile() as tmp:
                    client.download_fileobj(BUCKET,key,tmp);tmp.seek(0)
                    with tarfile.open(fileobj=tmp,mode="r:*") as tar:
                        member_index=0
                        for member in tar:
                            if not member.isfile() or not member.name.lower().endswith(".pdf"):continue
                            member_index+=1
                            if member_index<=cursor:continue
                            heartbeat(job)
                            if time.monotonic()-start>MAX_MINUTES*60:raise Pause("Worker time budget reached. Resume to continue.")
                            filename=PurePosixPath(member.name).name
                            pdfkey=f"data/pdf/year={year}/court={COURT}/bench={bench}/{filename}"
                            row=cache[partition].get(filename,{})
                            meta=get_meta(row,filename,year,bench,pdfkey)
                            matched=False;points=0;error=0
                            if member.size>50*1024*1024:
                                review(pdfkey,"PDF exceeds 50 MB worker cap");error=1
                            else:
                                data=tar.extractfile(member).read()
                                try:pages,failed=extract(data)
                                except Exception:
                                    pages=[];failed=True
                                test=" ".join(pages)+" "+str(row.get("description") or "")+" "+meta["title"]
                                if failed:
                                    review(pdfkey,"Some pages have insufficient extracted text or OCR failed; manual review required.");error=1
                                if any(pages) and relevant(test):
                                    set_decision_date(meta,pages)
                                    matched=True;points=index_doc(data,pages,meta,job)
                            checkpoint(archive_key,etag,member_index)
                            patch(job,scanned=job["scanned"]+1,matched=job["matched"]+int(matched),points=job["points"]+points,errors=job["errors"]+error,lease_until=lease())
                        checkpoint(archive_key,etag,member_index,True)
        patch(job,status="completed",message="Available selected archives processed; review unresolved extraction issues.",lease_until=None)
    except Cancelled:patch(job,status="cancelled",message="Cancelled; durable archive checkpoints retained.",lease_until=None)
    except Pause as ex:patch(job,status="paused",message=str(ex),lease_until=None)
    except Exception as ex:
        # Keep underlying credentials and documents out of logs.
        patch(job,status="failed",message=("Worker failure: "+str(ex))[:300] if isinstance(ex,RuntimeError) else "Worker failure: "+type(ex).__name__,lease_until=None)
        print("Worker failed:",type(ex).__name__,file=sys.stderr);sys.exit(1)
if __name__=="__main__":run()
