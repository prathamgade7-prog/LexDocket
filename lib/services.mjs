export class HttpError extends Error {constructor(status,message){super(message);this.status=status;}}
function cfg(k){const v=process.env[k];if(!v)throw new HttpError(503,'Server configuration missing: '+k);return v;}
async function request(url,{method='GET',headers={},body,timeout=25000}={}){
 const res=await fetch(url,{method,headers:{'Content-Type':'application/json',...headers},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(timeout)});
 const raw=await res.text();let data;try{data=JSON.parse(raw)}catch{data=null}
 if(!res.ok){const e=new HttpError(res.status===429?429:502,'Upstream service error ('+res.status+')');e.upstream=res.status;throw e;}
 return data;
}
const base=()=>cfg('SUPABASE_URL').replace(/\/$/,'');
const key=()=>cfg('SUPABASE_SERVICE_ROLE_KEY');
export function db(path,method='GET',body,prefer='return=representation'){return request(base()+'/rest/v1/'+path,{method,body,headers:{apikey:key(),Authorization:'Bearer '+key(),Prefer:prefer}})}
export function auth(path,method='GET',body,token=key()){return request(base()+'/auth/v1/'+path,{method,body,headers:{apikey:key(),Authorization:'Bearer '+token}})}
export async function identity(req,admin=false){
 const token=req.headers.authorization?.match(/^Bearer (.+)$/i)?.[1];if(!token)throw new HttpError(401,'Sign in required');
 let u;try{u=await auth('user','GET',undefined,token)}catch(e){if([400,401,403].includes(e.upstream))throw new HttpError(401,'Session expired');throw e}
 const [p]=await db('profiles?id=eq.'+encodeURIComponent(u.id)+'&select=id,email,role,active');
 if(!p?.active)throw new HttpError(403,'Account disabled or awaiting activation');if(admin&&p.role!=='admin')throw new HttpError(403,'Administrator access required');return p;
}
function qdrantSettings(){
 if(!process.env.QDRANT_URL||!process.env.QDRANT_API_KEY) throw new HttpError(503,'Judgment search is unavailable until an administrator connects the case index.');
 const fallback=process.env.GEMINI_API_KEY?'lexdocket_mva_bhc_gemini_v1':'lexdocket_mva_bhc_v1';
 return {url:process.env.QDRANT_URL.replace(/\/$/,''),key:process.env.QDRANT_API_KEY,collection:process.env.QDRANT_COLLECTION||fallback};
}
const upstashToken=()=>process.env.UPSTASH_VECTOR_REST_READONLY_TOKEN||process.env.UPSTASH_VECTOR_REST_TOKEN;
const usesUpstash=()=>Boolean(process.env.UPSTASH_VECTOR_REST_URL&&upstashToken());
export function checkResearchStorage(){if(!usesUpstash()) qdrantSettings();}
function upstash(path,method='GET',body){
 return request(cfg('UPSTASH_VECTOR_REST_URL').replace(/\/$/,'')+path,{method,body,headers:{Authorization:'Bearer '+upstashToken()}});
}
export function qdrant(path,method='GET',body){
 const {url,key,collection}=qdrantSettings();
 return request(url+'/collections/'+encodeURIComponent(collection)+path,{method,body,headers:{'api-key':key}});
}
export async function searchJudgments(dense,lexical,filter,year,bench){
 if(usesUpstash()){
  const filters=["scope = 'mva_bhc'","type = 'case'"];
  if(year) filters.push(`decision_year = ${year}`);
  if(bench) filters.push(`bench = '${bench}'`);
  const {result}=await upstash('/query','POST',{vector:dense,topK:35,includeMetadata:true,filter:filters.join(' AND ')});
  return [result.filter(hit=>hit.score>=0.625).map(hit=>({id:hit.id,score:hit.score,payload:hit.metadata}))];
 }
 const [semantic,keywords]=await Promise.all([
  qdrant('/points/query','POST',{query:dense,using:'dense',filter,limit:35,with_payload:true}),
  qdrant('/points/query','POST',{query:lexical,using:'lexical',filter,limit:35,with_payload:true})
 ]);
 return [semantic.result.points.filter(hit=>hit.score>=0.25),keywords.result.points.filter(hit=>hit.score>0)];
}
export async function indexOverview(){
 if(usesUpstash()){
  const {result}=await upstash('/info');
  return {points:result.vectorCount,status:result.pendingVectorCount?'Indexing':'Available'};
 }
 const {result}=await qdrant('');
 return {points:result.points_count,status:result.status};
}
function openai(path,body,timeout=25000){return request('https://api.openai.com/v1/'+path,{method:'POST',body,headers:{Authorization:'Bearer '+cfg('OPENAI_API_KEY')},timeout})}
async function gemini(model,method,body,timeout=22000){
 const url='https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(model)+':'+method;
 const options={method:'POST',body,headers:{'x-goog-api-key':cfg('GEMINI_API_KEY')},timeout};
 try{return await request(url,options)}catch(error){
  if(method!=='embedContent'||![502,503,504].includes(error.upstream)) throw error;
  return request(url,options);
 }
}
export async function embed(question){
 if(!process.env.GEMINI_API_KEY){
  const result=await openai('embeddings',{model:'text-embedding-3-small',dimensions:512,input:question});
  return result.data[0].embedding;
 }
 const result=await gemini('gemini-embedding-2','embedContent',{
  content:{parts:[{text:`task: search result | query: ${question}`}]},outputDimensionality:512
 },15000);
 const vector=result?.embedding?.values;
 if(!Array.isArray(vector)||vector.length!==512||!vector.every(Number.isFinite)) throw new HttpError(502,'Gemini returned an invalid search embedding.');
 return vector;
}
export async function generateResearch(system,input,schema,{review=false}={}){
 let text;
 if(!process.env.GEMINI_API_KEY){
  const result=await openai('chat/completions',{model:process.env.OPENAI_CHAT_MODEL||'gpt-4o-mini',temperature:0.1,max_tokens:3200,response_format:{type:'json_object'},messages:[{role:'system',content:system+' Return valid JSON matching this schema: '+JSON.stringify(schema)},{role:'user',content:input}]});
  text=result.choices?.[0]?.message?.content;
 }else{
  const config={
   systemInstruction:{parts:[{text:system}]},contents:[{role:'user',parts:[{text:input}]}],
   generationConfig:{temperature:0.1,maxOutputTokens:5000,responseMimeType:'application/json',responseJsonSchema:schema}
  };
  const draftModel=process.env.GEMINI_CHAT_MODEL||'gemini-3.5-flash-lite';
  const reviewerModel=process.env.GEMINI_REVIEW_MODEL||'gemini-4-hydrogen';
  const model=review?reviewerModel:draftModel;
  let result;
  try{result=await gemini(model,'generateContent',config)}catch(error){
   if(![429,500,502,503,504].includes(error.upstream)&&!['TimeoutError','AbortError'].includes(error.name)) throw error;
   const alternate=review?draftModel:reviewerModel;
   result=await gemini(alternate===model?'gemini-flash-latest':alternate,'generateContent',config);
  }
  const candidate=result?.candidates?.[0];
  if(candidate?.finishReason==='STOP') text=candidate.content?.parts?.filter(part=>!part.thought&&typeof part.text==='string').map(part=>part.text).join('');
 }
 if(!text) return null;
 try{return JSON.parse(text)}catch{return null}
}
export async function dispatch(){
 const repo=cfg('GITHUB_REPO');if(!/^[\w.-]+\/[\w.-]+$/.test(repo))throw new HttpError(503,'Invalid GitHub repo configuration');
 await request('https://api.github.com/repos/'+repo+'/actions/workflows/ingest.yml/dispatches',{method:'POST',headers:{Authorization:'Bearer '+cfg('GITHUB_TOKEN'),Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'},body:{ref:process.env.GITHUB_REF||'main'}});
}
