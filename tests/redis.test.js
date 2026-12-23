import {test} from 'node:test'
import assert from 'node:assert/strict'
import journal from '../api/journal.js'
import {cookie,safePost} from '../lib/session.js'
import {connection,loginAllowed} from '../lib/redis.js'
import {equityMaster} from '../api/market.js'
import {readFileSync,readdirSync} from 'node:fs'
import {scryptSync} from 'node:crypto'
import auth from '../api/auth.js'
const env=process.env
const salt='a'.repeat(32)
Object.assign(env,{VERCEL:'1',JWT_SECRET:'p'.repeat(40),LOGIN_HASH:salt+':'+scryptSync('test-pass',salt,64).toString('hex')})
for(const prefix of ['UPSTASH_REDIS_REST','KV_REST_API'])for(const suffix of ['TOKEN','URL'])delete env[prefix+'_'+suffix]
const req={method:'POST',headers:{'x-laxmi':'1'},body:{}}
const res={setHeader(k,v){this[k]=v},status(n){this.n=n;return this},json(x){return x}}
test('reject cross-site, missing login, invalid Redis host and malformed journal writes',async()=>{
 assert.equal(safePost({...req,headers:{'x-laxmi':'1','sec-fetch-site':'cross-site'}}),false)
 await journal(req,res);assert.equal(res.n,401)
 req.headers.cookie=cookie().split(';')[0]
 assert.match(res['Cache-Control'],/no-store/)
 assert.match(res['Cache-Control'],/private/)
 env.KV_REST_API_URL='https://test.upstash.io.bad.example';env.KV_REST_API_TOKEN='FAKE_KEY'
 assert.equal(connection(),undefined)
 await journal(req,res);assert.equal(res.n,503)
 env.KV_REST_API_URL='https://test.upstash.io'
 await journal({...req,body:{rows:[{event_id:'bad',payload:{}}]}},res)
 assert.equal(res.n,400)
})
test('write, read and fail safely with both Vercel connection name formats',async()=>{
 const payload={id:'S5:NSE_3045:123',source:'S5',start:123,q:1,entry:250}
 const row={event_id:'auto:'+payload.id,occurred:123,payload}
 global.fetch=async(url,options)=>{
 assert.equal(url,'https://test.upstash.io')
 assert.equal(options.headers.Authorization,'Bearer FAKE_KEY')
 const args=JSON.parse(options.body)
 assert.equal(args[0],'EVAL')
 assert.equal(args[2],2)
 if(args[1].includes('HSET')){
 assert.equal(args[5],row.event_id)
 assert.deepEqual(JSON.parse(args[7]).payload,payload)
 return {ok:true,json:async()=>({result:1})}
 }
 return {ok:true,json:async()=>({result:[JSON.stringify({payload})]})}
 }
 assert.deepEqual(await journal({...req,body:{rows:[row]}},res),{saved:1})
 env.UPSTASH_REDIS_REST_URL='https://test.upstash.io/'
 env.UPSTASH_REDIS_REST_TOKEN='FAKE_KEY'
 assert.deepEqual(await journal(req,res),{rows:[{payload}]})
 global.fetch=async()=>({ok:false,status:403})
 assert.doesNotMatch(JSON.stringify(await journal(req,res)),/FAKE_KEY/)
 assert.equal(res.n,502)
})
test('production cookie and distributed login limit',async()=>{
 global.fetch=async()=>({ok:true,json:async()=>({result:1})})
 const login={...req,body:{username:'Pratham',password:'test-pass'}}
 assert.ok((await auth(login,res)).signedIn)
 assert.match(res['Set-Cookie'],/Secure/)
 global.fetch=async()=>({ok:true,json:async()=>({result:11})})
 assert.equal(await loginAllowed('abc'),false)
 await auth(login,res);assert.equal(res.n,429)
})
test('equity lookup rejects wrong exchange and series',()=>{
 assert.deepEqual(equityMaster('EXCH,TRADING_SYMBOL,SECURITY_ID,SERIES\nNSE,TCS,11536,EQ\nBSE,TCS,1,EQ\nNSE,ITC,99,BE'),{NSE_11536:'TCS'})
})
test('production assets have no server credentials or missing imports',()=>{
 const files=readdirSync('dist')
 for(const file of files){
 if(file.endsWith('.png'))continue
 const s=readFileSync('dist/'+file,'utf8')
 assert.doesNotMatch(s,/process\.env|FAKE_KEY|INDMONEY_MPIN|INDMONEY_CLIENT_ID|INDMONEY_TOTP_SECRET|UPSTASH_REDIS_REST_TOKEN/)
 for(const [,dep] of s.matchAll(/(?:from |import\()'\.\/([^']+)'/g))assert.ok(files.includes(dep),dep)
 }
 assert.ok(files.includes('index.html'))
 assert.ok(!files.includes('app.js'))
})
