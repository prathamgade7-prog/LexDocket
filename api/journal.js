import {safePost,authenticated} from '../lib/session.js'
import {connection,command} from '../lib/redis.js'
const keys=['{laxmi}:timeline','{laxmi}:events']
// Retried writes are idempotent. A stale page cannot reopen a closed trade.
const write=`
local saved=0
for i=1,#ARGV,3 do
 local id=ARGV[i]
 local old=redis.call('HGET',KEYS[2],id)
 if not old or (not cjson.decode(old).endTime and cjson.decode(ARGV[i+2]).endTime) then
  redis.call('HSET',KEYS[2],id,ARGV[i+2])
  redis.call('ZADD',KEYS[1],ARGV[i+1],id)
 end
 saved=saved+1
end
return saved`
const read=`
local ids=redis.call('ZREVRANGE',KEYS[1],ARGV[1],ARGV[2])
if #ids==0 then return {} end
return redis.call('HMGET',KEYS[2],unpack(ids))`
function valid(r){
 if(!r||typeof r.event_id!=='string'||!/^(auto|manual):[a-zA-Z0-9_:.-]{1,150}$/.test(r.event_id)||!Number.isSafeInteger(r.occurred)||r.occurred<=0)return false
 const p=r.payload
 if(!p||typeof p!=='object'||Array.isArray(p)||JSON.stringify(p).length>3000)return false
 if(!Number.isSafeInteger(p.q)||p.q<=0||!Number.isFinite(p.price??p.entry)||(p.price??p.entry)<=0)return false
 if(r.event_id.startsWith('manual:'))return ['Buy','Sell'].includes(p.side)&&p.time===r.occurred&&r.event_id==='manual:'+p.time+':'+p.id+':'+p.side
 return p.start===r.occurred&&r.event_id==='auto:'+p.id&&/^(Master|Selective|S([1-9]|1[0-7]))$/.test(p.source)&&(!p.end||Number.isSafeInteger(p.end)&&p.end>=p.start)
}
export default async function journal(req,res){
 res.setHeader('Cache-Control','private, no-store')
 const fail=(n,error)=>res.status(n).json({error})
 if(!safePost(req)||!authenticated(req))return fail(401,'Sign in again.')
 if(!connection())return fail(503,'Connect Upstash Redis to this Vercel project and redeploy.')
 const {rows,offset=0}=req.body||{}
 try{
 if(rows!==undefined){
 if(!Array.isArray(rows)||!rows.length||rows.length>100||JSON.stringify(rows).length>180000||!rows.every(valid))return fail(400,'Invalid journal batch.')
 const values=rows.flatMap(r=>[r.event_id,String(r.occurred),JSON.stringify({payload:r.payload,endTime:r.payload.end||undefined})])
 const saved=await command(['EVAL',write,2,...keys,...values])
 if(saved!==rows.length)throw Error()
 return res.json({saved})
 }
 if(!Number.isSafeInteger(offset)||offset<0||offset>10000000)return fail(400,'Invalid page.')
 const data=await command(['EVAL',read,2,...keys,String(offset),String(offset+99)])
 return res.json({rows:data.map(value=>({payload:JSON.parse(value).payload}))})
 }catch{return fail(502,'Redis unavailable. Check the Vercel database connection and quota.')}
}
