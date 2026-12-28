import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/index.js';

Object.assign(process.env,{
 SUPABASE_URL:'https://supabase.test',SUPABASE_SERVICE_ROLE_KEY:'secret',QDRANT_URL:'https://qdrant.test',
 QDRANT_API_KEY:'secret',OPENAI_API_KEY:'secret'
});
const json=value=>new Response(JSON.stringify(value));
const user={id:'7f6f4d30-9c22-4cfe-a999-a353589d12cc',email:'user@test.example',role:'advocate',active:true};
const fixture={doc_id:'a',title:'Example fixture',type:'case',text:'Fixture evidence.',source_key:'data/pdf/year=2024/court=27_1/bench=hcaurdb/test.pdf',page:1};
const draft=(references=['S1'])=>({status:'supported',claims:[{section:'answer',text:'Fixture proposition.',references}],missing:[]});

async function call(body,token='mock'){
 let status,result;
 const res={setHeader(){},status(value){status=value;return this},json(value){result=value;return this}};
 await handler({method:'POST',headers:token?{authorization:'Bearer '+token}:{},body},res);
 return {status,result};
}

test('research requires authentication and withholds rejected or invalid claims',async()=>{
 const original=globalThis.fetch;
 let mode='success',reviewed=0;
 globalThis.fetch=async(url,options)=>{
  if(url.includes('/auth/v1/user'))return json({id:user.id});
  if(url.includes('/rest/v1/profiles'))return json([{...user,active:mode!=='disabled'}]);
  if(url.includes('reserve_query'))return json(true);
  if(url.includes('/embeddings'))return json({data:[{embedding:[0.1]}]});
  if(url.includes('/points/query'))return json({result:{points:mode==='empty'?[]:[{id:'p1',score:.8,payload:fixture}]}});
  if(url.includes('/chat/completions')){
   const input=JSON.parse(JSON.parse(options.body).messages[1].content);
   if(input.claims)reviewed++;
   const value=input.claims?{supported:mode==='rejected'?[]:[1]}:draft(mode==='invalid'?['S1','S99']:['S1']);
   return json({choices:[{message:{content:JSON.stringify(value)}}]});
  }
  throw Error(url);
 };
 const question={action:'research',question:'Find a relevant case'};
 try{
  assert.equal((await call({action:'me'},null)).status,401);
  assert.equal((await call({action:'admin.overview'})).status,403);
  mode='disabled';assert.equal((await call({action:'me'})).status,403);
  mode='success';let result=(await call(question)).result;
  assert.equal(result.status,'supported');assert.match(result.answer,/Fixture proposition\. \[S1\]/);assert.equal(result.sources.length,1);
  mode='invalid';result=(await call(question)).result;assert.equal(result.grounded,false);assert.doesNotMatch(result.answer,/Fixture proposition/);
  assert.equal(reviewed,1);
  mode='rejected';result=(await call(question)).result;assert.equal(result.grounded,false);assert.doesNotMatch(result.answer,/Fixture proposition/);
  mode='empty';assert.deepEqual((await call(question)).result.sources,[]);
 }finally{globalThis.fetch=original}
});

test('Gemini uses decision year and keeps just the claims that pass independent review',async()=>{
 const original=globalThis.fetch;
 Object.assign(process.env,{GEMINI_API_KEY:'gemini-test',UPSTASH_VECTOR_REST_URL:'https://vector.test',UPSTASH_VECTOR_REST_READONLY_TOKEN:'read-only'});
 globalThis.fetch=async(url,options)=>{
  if(url.includes('/auth/v1/user'))return json({id:user.id});
  if(url.includes('/rest/v1/profiles'))return json([user]);
  if(url.includes('reserve_query'))return json(true);
  const body=JSON.parse(options.body);
  if(url.endsWith(':embedContent')){
   assert.equal(options.headers['x-goog-api-key'],'gemini-test');
   assert.equal(body.outputDimensionality,512);
   return json({embedding:{values:Array(512).fill(.1)}});
  }
  if(url==='https://vector.test/query'){
   assert.equal(options.headers.Authorization,'Bearer read-only');
   assert.equal(body.filter,"scope = 'mva_bhc' AND type = 'case' AND decision_year = 2025 AND bench = 'hcaurdb'");
   return json({result:[{id:'case-1',score:.9,metadata:{...fixture,date:'2025-04-28',decision_year:2025,year:2024}}]});
  }
  if(url.endsWith(':generateContent')){
   assert.equal(body.generationConfig.responseMimeType,'application/json');
   const input=JSON.parse(body.contents[0].parts[0].text);
   assert.equal(input.evidence[0].date,'2025-04-28');
   const result=draft();
   result.claims.push({section:'analysis',text:'Unsupported disposition.',references:['S1']});
   return json({candidates:[{finishReason:'STOP',content:{parts:[{thought:true,text:'Internal'},{text:JSON.stringify(input.claims?{supported:[1]}:result)}]}}]});
  }
  throw Error(url);
 };
 try{
  const result=(await call({action:'research',question:'Find a relevant case',year:2025,bench:'hcaurdb'})).result;
  assert.equal(result.status,'partial');assert.match(result.answer,/Fixture proposition/);assert.doesNotMatch(result.answer,/Unsupported disposition/);
 }finally{
  globalThis.fetch=original;
  delete process.env.GEMINI_API_KEY;
  delete process.env.UPSTASH_VECTOR_REST_URL;
  delete process.env.UPSTASH_VECTOR_REST_READONLY_TOKEN;
 }
});
