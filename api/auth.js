import {createHmac} from 'node:crypto'
import {connection,loginAllowed} from '../lib/redis.js'
import {configured,authenticated,cookie,validPassword,safePost} from '../lib/session.js'
const failures=new Map()
export default async function auth(req,res){
 res.setHeader('Cache-Control','private, no-store')
 if(!configured())return res.status(503).json({error:'Set JWT_SECRET and LOGIN_HASH on the server and redeploy.'})
 if(req.method==='GET')return res.json({signedIn:authenticated(req)})
 if(!safePost(req))return res.status(403).json({error:'Request blocked.'})
 if(req.body?.logout===true){
 res.setHeader('Set-Cookie',cookie(true))
 return res.json({signedIn:false})
 }
 const key=process.env.VERCEL?req.headers['x-vercel-forwarded-for']||'shared':'local'
 if(connection()){
 const fingerprint=createHmac('sha256',process.env.JWT_SECRET).update(String(key)).digest('hex')
 try{
 if(!await loginAllowed(fingerprint))return res.status(429).json({error:'Wait one minute before trying again.'})
 }catch{/* Keep the instance limit below when Redis cannot respond. */}
 }
 const recent=(failures.get(key)||[]).filter(t=>Date.now()-t<60000)
 if(recent.length>=5)return res.status(429).json({error:'Too many attempts. Wait one minute.'})
 if(!validPassword(req.body?.username,req.body?.password)){
 if(failures.size>2000)failures.clear()
 failures.set(key,[...recent,Date.now()])
 return res.status(401).json({error:'Incorrect username or password.'})
 }
 failures.delete(key)
 res.setHeader('Set-Cookie',cookie())
 return res.json({signedIn:true})
}
