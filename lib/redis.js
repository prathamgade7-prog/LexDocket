// Only allow the Upstash REST host. Never send a database token to a client-provided URL.
export function connection(){
 for(const prefix of ['UPSTASH_REDIS_REST','KV_REST_API']){
 const url=process.env[prefix+'_URL']?.trim().replace(/\/$/,'')
 const token=process.env[prefix+'_TOKEN']?.trim()
 if(url&&token&&/^https:\/\/[a-z0-9-]+\.upstash\.io$/i.test(url))return {url,token}
 }
}
export async function command(args){
 const db=connection()
 if(!db)throw Error('Database unavailable')
 const r=await fetch(db.url,{method:'POST',headers:{Authorization:'Bearer '+db.token,'Content-Type':'application/json'},body:JSON.stringify(args),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(6000)})
 if(!r.ok)throw Error('Redis request failed')
 const data=await r.json()
 if(data.error||data.result===undefined)throw Error('Redis command failed')
 return data.result
}
export async function loginAllowed(ipHash){
 const script="local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],60) end; return n"
 return Number(await command(['EVAL',script,1,'laxmi:login:'+ipHash]))<=10
}
