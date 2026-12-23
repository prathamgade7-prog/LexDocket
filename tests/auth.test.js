import test from 'node:test'
import assert from 'node:assert/strict'
import {scryptSync} from 'node:crypto'
import auth from '../api/auth.js'
import quotes from '../api/quotes.js'
const req={method:'POST',headers:{'x-laxmi':'1'},body:{username:'Pratham',password:'fixture'}}
const res={setHeader(k,v){this[k]=v},status(n){this.n=n;return this},json(x){return x}}
test('JWT sessions, logout and quote access',async()=>{
 const salt='a'.repeat(32)
 Object.assign(process.env,{VERCEL:'1',JWT_SECRET:'k'.repeat(48),LOGIN_HASH:salt+':'+scryptSync('fixture',salt,64).toString('hex')})
 delete process.env.INDMONEY_TOKEN
 delete process.env.INDMONEY_CODES
 await quotes(req,res);assert.equal(res.n,401)
 await auth({...req,body:{username:'Pratham',password:'incorrect'}},res);assert.equal(res.n,401)
 assert.ok((await auth(req,res)).signedIn)
 const cookie=res['Set-Cookie']
 assert.match(cookie,/HttpOnly; SameSite=Strict.*Secure/)
 req.headers.cookie=cookie.split(';')[0]+'x'
 assert.equal((await auth({...req,method:'GET'},res)).signedIn,false)
 req.headers.cookie=cookie.split(';')[0]
 assert.ok((await auth({...req,method:'GET'},res)).signedIn)
 assert.match((await quotes(req,res)).error,/INDMONEY_TOKEN/)
 process.env.INDMONEY_TOKEN='fake'
 global.fetch=async()=>({ok:false,status:403})
 assert.match((await quotes(req,res)).error,/rejected/)
 global.fetch=async(url,options)=>{
 assert.equal(options.headers.Authorization,'fake')
 return {ok:true,json:async()=>({data:{NSE_3045:{live_price:123}}})}
 }
 assert.equal((await quotes(req,res))[0].price,123)
 const now=Date.now;Date.now=()=>now()+29000000
 assert.equal((await auth({...req,method:'GET'},res)).signedIn,false)
 Date.now=now
 await auth({...req,body:{logout:true}},res)
 assert.match(res['Set-Cookie'],/Max-Age=0/)
})
