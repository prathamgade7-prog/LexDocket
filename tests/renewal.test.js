import test from 'node:test'
import assert from 'node:assert/strict'
import {brokerSession,totp} from '../lib/indmoney.js'
import quotes from '../api/quotes.js'
import {cookie} from '../lib/session.js'
const secret='GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'
const env=process.env
test('RFC 6238 SHA-1 vectors truncated to six digits',()=>{
 assert.equal(totp(secret,59000),'287082')
 assert.equal(totp(secret,1111111109000),'081804')
 assert.throws(()=>totp('123456',59000))
})
test('shared cache, expiry, lockout and safe manual fallback',async t=>{
 const orig=Date.now,old=global.fetch
 t.after(()=>{Date.now=orig;global.fetch=old})
 let now=Date.parse('2026-12-17T09:00:00+05:30')
 Date.now=()=>now
 Object.assign(env,{JWT_SECRET:'x'.repeat(40),LOGIN_HASH:'a'.repeat(32)+':'+'b'.repeat(128),INDMONEY_TOKEN:'manual-fixture',INDMONEY_CLIENT_ID:'test1',INDMONEY_MPIN:'0123',INDMONEY_TOTP_SECRET:secret,UPSTASH_REDIS_REST_URL:'https://example.upstash.io',UPSTASH_REDIS_REST_TOKEN:'dummy'})
 let generated=0,status=200,redisDown=false
 const storage=new Map()
 const set=(key,value,ttl)=>storage.set(key,{value,until:ttl?now+ttl*1000:Infinity})
 const get=key=>storage.get(key)?.until>now?storage.get(key).value:null
 global.fetch=async(url,options)=>{
 if(url==='https://example.upstash.io'){
 if(redisDown)throw Error('test outage')
 const [cmd,script,count,session,blocked,gate,nonce,value,ttl]=JSON.parse(options.body)
 assert.equal(cmd,'EVAL');assert.equal(count,3)
 let result
 if(script.includes('generate')){
 result=get(session)||(get(blocked)?'blocked':get(gate)?'waiting':'generate')
 if(result==='generate')set(gate,nonce,90)
 }else{
 assert.equal(get(gate),nonce)
 if(value==='blocked')set(blocked,'1')
 else if(value==='cooldown')set(gate,nonce,+ttl)
 else set(session,value,+ttl)
 result=1
 }
 return {ok:true,json:async()=>({result})}
 }
 if(url.startsWith('https://api.indstocks.com/market/quotes/ltp')){
 assert.equal(options.headers.Authorization,'private-token-1')
 return {ok:true,json:async()=>({data:{NSE_3045:{live_price:100}}})}
 }
 assert.equal(url,'https://api.indmoney.com/generate/token')
 assert.equal(options.headers['x-api-key'],env.INDMONEY_CLIENT_ID)
 assert.deepEqual(JSON.parse(options.body),{mpin:'0123',totp:totp(secret,now)})
 generated++
 return {ok:status===200,status,json:async()=>({token:'private-token-'+generated,expires_in:Date.parse('2026-12-'+(generated===1?'18':'19')+'T07:00:00+05:30')/1000})}
 }
 const parallel=await Promise.all([brokerSession(),brokerSession()])
 assert.equal(generated,1)
 assert.ok(parallel.some(x=>x.mode==='Automatic'))
 assert.doesNotMatch(JSON.stringify([...storage]),/private-token|GEZDGNBV/)
 now+=120000
 const cold=await import('../lib/indmoney.js?second')
 assert.equal((await cold.brokerSession()).token,'private-token-1')
 assert.equal(generated,1)
 const req={method:'POST',headers:{'x-laxmi':'1',cookie:cookie().split(';')[0]}}
 const res={setHeader(){},status(n){this.n=n;return this},json(x){return x}}
 assert.deepEqual(await quotes(req,res),[{code:'NSE_3045',price:100}])
 now=Date.parse('2026-12-18T07:00:02+05:30')
 assert.equal((await brokerSession()).token,'private-token-2')
 assert.equal(generated,2)
 env.INDMONEY_CLIENT_ID='test2';status=400
 assert.match((await brokerSession()).error,/paused/)
 now+=86400000
 assert.match((await brokerSession()).error,/paused/)
 assert.equal(generated,3)
 env.INDMONEY_CLIENT_ID='test3';status=429
 await brokerSession();now+=120000;await brokerSession()
 assert.equal(generated,4)
 redisDown=true
 assert.match((await brokerSession()).error,/Redis/)
 assert.equal(generated,4)
 delete env.INDMONEY_MPIN
 assert.match((await brokerSession()).error,/MPIN/)
 delete env.INDMONEY_CLIENT_ID;delete env.INDMONEY_TOTP_SECRET
 assert.equal((await brokerSession()).mode,'Manual')
})
