import re, math, hashlib, uuid
PATTERN=re.compile(r"motor\s+vehicles?\s+act|\bm\.?\s*v\.?\s*act\b|motor\s+accident\s+claims?\s+tribunal|\bMACT\b|motor\s+accident\s+claim|मोटार\s+वाहन\s+अधिनियम|मोटर\s+यान\s+अधिनियम",re.I)
def relevant(text): return bool(PATTERN.search(text))
def sparse(s):
    counts={}
    for t in re.findall(r"[a-z0-9]+",s.lower()):
        if len(t)<2: continue
        h=2166136261
        for c in t: h=((h^ord(c))*16777619)&0xffffffff
        counts[h]=counts.get(h,0)+1
    keys=sorted(counts)
    return {"indices":keys,"values":[1+math.log(counts[k]) for k in keys]}
def chunks(pages,size=2000,overlap=250):
    for page,text in enumerate(pages,1):
        text=re.sub(r"\s+"," ",text).strip()
        if not text: continue
        start=0
        while start<len(text):
            end=min(len(text),start+size)
            if end<len(text):
                boundary=text.rfind(" ",start+size//2,end)
                if boundary>start: end=boundary
            yield page,text[start:end]
            if end==len(text):break
            start=max(start+1,end-overlap)
def digest(data):return hashlib.sha256(data).hexdigest()
def point_id(doc,version,index):return str(uuid.uuid5(uuid.NAMESPACE_URL,f"lexdocket:{doc}:{version}:{index}"))
