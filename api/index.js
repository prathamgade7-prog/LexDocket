import {identity,db,auth,indexOverview,dispatch,HttpError} from '../lib/services.mjs';
import {researchQuestion} from '../lib/research.mjs';
const err=(status,message)=>{throw new HttpError(status,message)};
const e=encodeURIComponent;
const int=(x,min,max)=>Number.isInteger(x)&&x>=min&&x<=max;
const uuid=x=>typeof x==='string'&&/^[0-9a-f-]{36}$/i.test(x);
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json');
 try{
 if(req.method!=='POST')err(405,'POST required');
 let b=req.body;if(typeof b==='string')b=JSON.parse(b);if(!b||typeof b!=='object')err(400,'Invalid request');
 const action=b.action;let out;
 if(action==='login'){
 if(typeof b.email!=='string'||typeof b.password!=='string'||b.email.length>254||b.password.length>256)err(400,'Invalid credentials');
 try{const a=await auth('token?grant_type=password','POST',{email:b.email,password:b.password});out={token:a.access_token}}catch(ex){if([400,401,403].includes(ex.upstream))err(401,'Invalid credentials');throw ex}
 }else{
 const p=await identity(req,action?.startsWith('admin.'));
 switch(action){
 case 'me': out=p;break;
 case 'password':{if(typeof b.password!=='string'||b.password.length<12||b.password.length>128)err(400,'Use 12–128 characters');await auth('user','PUT',{password:b.password},req.headers.authorization.match(/^Bearer (.+)$/i)[1]);out={ok:true};break;}
 case 'research':{
 const q=String(b.question||'').trim();if(q.length<5||q.length>4000)err(400,'Use 5–4000 characters');
 if(b.year&&!int(b.year,1950,2100))err(400,'Invalid year');
 const bench=String(b.bench||'');if(bench&&!/^[\w-]{1,40}$/.test(bench))err(400,'Invalid bench code');
 if(!await db('rpc/reserve_query','POST',{p_user:p.id,p_limit:30}))err(429,'Daily research limit reached');
 out=await researchQuestion(q,b.year||null,bench);
 break;
 }
 case 'admin.overview':{
 const [users,jobs,review,activity]=await Promise.all([db('profiles?select=id,email,role,active,created_at&order=created_at.desc&limit=200'),db('jobs?select=*&order=id.desc&limit=30'),db('review?status=eq.pending&order=updated_at.desc&limit=100'),db('activity?select=id,user_id,action,created_at&order=id.desc&limit=50')]);
 let index=null;try{index=await indexOverview()}catch{}
 out={users,jobs,review,activity,index};break;
 }
 case 'admin.createUser':{
 if(typeof b.email!=='string'||!/^\S+@\S+\.\S+$/.test(b.email)||b.email.length>254||typeof b.password!=='string'||b.password.length<12||b.password.length>128)err(400,'Valid email and 12+ character temporary password required');
 const u=await auth('admin/users','POST',{email:b.email,password:b.password,email_confirm:true});
 try{await db('profiles','POST',{id:u.id,email:u.email,role:'advocate',active:true})}catch(ex){await auth('admin/users/'+e(u.id),'DELETE').catch(()=>{});throw ex}
 out={ok:true};break;
 }
 case 'admin.toggleUser':{
 if(!uuid(b.id)||b.id===p.id||typeof b.active!=='boolean')err(400,'Invalid account');
 const rows=await db('profiles?id=eq.'+e(b.id)+'&role=eq.advocate','PATCH',{active:b.active});if(!rows.length)err(404,'Advocate not found');out={ok:true};break;
 }
 case 'admin.start':{
 if(!int(b.from,1950,2100)||!int(b.to,b.from,new Date().getUTCFullYear()))err(400,'Invalid year range');
 const [job]=await db('jobs','POST',{requested_by:p.id,from_year:b.from,to_year:b.to});
 let dispatched=true;try{await dispatch()}catch{dispatched=false}
 out={job,dispatched};break;
 }
 case 'admin.resume':{
 if(!int(b.id,1,Number.MAX_SAFE_INTEGER))err(400,'Invalid job');
 const rows=await db('jobs?id=eq.'+b.id+'&status=in.(paused,failed)','PATCH',{status:'queued',cancel_requested:false,lease_until:null,message:'Resumed'});if(!rows.length)err(409,'Job cannot be resumed');
 let dispatched=true;try{await dispatch()}catch{dispatched=false}out={dispatched};break;
 }
 case 'admin.dispatch':await dispatch();out={ok:true};break;
 case 'admin.cancel':{
 if(!int(b.id,1,Number.MAX_SAFE_INTEGER))err(400,'Invalid job');
 await db('jobs?id=eq.'+b.id+'&status=in.(queued,paused)','PATCH',{cancel_requested:true,status:'cancelled',lease_until:null,message:'Cancelled'});await db('jobs?id=eq.'+b.id+'&status=eq.running','PATCH',{cancel_requested:true});out={ok:true};break;
 }
 case 'admin.review':{
 if(!int(b.id,1,Number.MAX_SAFE_INTEGER))err(400,'Invalid review');
 await db('review?id=eq.'+b.id,'PATCH',{status:'reviewed',updated_at:new Date().toISOString()});out={ok:true};break;
 }
 default:err(400,'Unknown action');
 }
 }
 return res.status(200).json(out);
 }catch(ex){const status=ex instanceof HttpError?ex.status:ex instanceof SyntaxError?400:500;return res.status(status).json({error:ex instanceof HttpError?ex.message:status===400?'Malformed input':'Unexpected service failure'});}
}
