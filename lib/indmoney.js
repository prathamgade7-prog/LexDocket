import {createHmac,createHash,createCipheriv,createDecipheriv,randomBytes} from 'node:crypto'
import {connection,command} from './redis.js'

const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
function decode(secret){
 const raw=secret.toUpperCase().replace(/\s/g,'').replace(/=+$/,'')
 if(!/^[A-Z2-7]{16,256}$/.test(raw)||![0,2,4,5,7].includes(raw.length%8))throw Error()
 let bits=0,value=0
 const bytes=[]
 for(const c of raw){
 value=(value<<5)|alphabet.indexOf(c)
 bits+=5
 if(bits>=8){bits-=8;bytes.push((value>>>bits)&255)}
 }
 if(value&((1<<bits)-1))throw Error()
 return Buffer.from(bytes)
}
export function totp(secret,ms){
 const counter=Buffer.alloc(8)
 counter.writeBigUInt64BE(BigInt(Math.floor(ms/30000)))
 const mac=createHmac('sha1',decode(secret)).update(counter).digest()
 return String((mac.readUInt32BE(mac[19]&15)&0x7fffffff)%1000000).padStart(6,'0')
}
function encrypt(key,value){
 const iv=randomBytes(12)
 const c=createCipheriv('aes-256-gcm',key,iv)
 const bytes=Buffer.concat([c.update(JSON.stringify(value),'utf8'),c.final()])
 return Buffer.concat([iv,c.getAuthTag(),bytes]).toString('base64url')
}
function decrypt(key,data){
 const buf=Buffer.from(data,'base64url')
 const c=createDecipheriv('aes-256-gcm',key,buf.subarray(0,12))
 c.setAuthTag(buf.subarray(12,28))
 return JSON.parse(Buffer.concat([c.update(buf.subarray(28)),c.final()]).toString('utf8'))
}
// Reserve before contacting the broker. One atomic decision across Vercel instances.
const reserve=`
local active=redis.call('GET',KEYS[1])
if active then return active end
if redis.call('EXISTS',KEYS[2])==1 then return 'blocked' end
if redis.call('SET',KEYS[3],ARGV[1],'NX','EX',90) then return 'generate' end
return 'waiting'`
const finish=`
if redis.call('GET',KEYS[3])~=ARGV[1] then return 0 end
if ARGV[2]=='blocked' then redis.call('SET',KEYS[2],'1')
elseif ARGV[2]=='cooldown' then redis.call('EXPIRE',KEYS[3],tonumber(ARGV[3]))
else redis.call('SET',KEYS[1],ARGV[2],'EX',tonumber(ARGV[3])) end
return 1`
const blocked='INDmoney renewal paused. Check Client ID, MPIN and TOTP setup privately in Vercel. Correct the settings and redeploy.'
const waiting='INDmoney renewal pending or cooling down. Prices are paused until the next successful refresh.'
const unavailable='Automatic renewal needs a working Upstash Redis connection. Check Vercel Storage.'
let memo
export async function brokerSession(){
 const id=process.env.INDMONEY_CLIENT_ID?.trim()
 const mpin=process.env.INDMONEY_MPIN?.trim()
 const secret=process.env.INDMONEY_TOTP_SECRET?.trim()
 if(!id&&!mpin&&!secret){
 const token=process.env.INDMONEY_TOKEN?.trim()
 return token?{token,mode:'Manual'}:{error:'Configure automatic INDmoney renewal or set INDMONEY_TOKEN on the server.'}
 }
 if(!id||!mpin||!secret||!/^\d{4,6}$/.test(mpin)||!/^[!-~]{1,128}$/.test(id)||(process.env.JWT_SECRET||'').length<32)
 return {error:'Check INDMONEY_CLIENT_ID, INDMONEY_MPIN and INDMONEY_TOTP_SECRET in Vercel.'}
 if(process.env.VERCEL_ENV&&process.env.VERCEL_ENV!=='production')return {error:'Automatic broker login is enabled only on the production deployment.'}
 if(!connection())return {error:unavailable}
 let key
 try{
 key=createHmac('sha256',process.env.JWT_SECRET).update('laxmi:indmoney:v1:'+id+':'+mpin+':').update(decode(secret)).digest()
 }catch{return {error:'Invalid INDmoney authenticator setup key. Use the Base32 secret, not the six-digit code.'}}
 const tag='{ind:'+createHash('sha256').update(id).digest('hex').slice(0,32)+'}'
 const version=createHmac('sha256',key).update('config').digest('hex')
 const keys=[tag+':session:'+version,tag+':blocked:'+version,tag+':gate']
 if(memo?.version===version&&memo.until>Date.now())return memo.session
 const nonce=randomBytes(16).toString('hex')
 const persist=(value,ttl)=>command(['EVAL',finish,3,...keys,nonce,value,String(ttl)])
 try{
 const action=await command(['EVAL',reserve,3,...keys,nonce])
 if(action==='blocked')return {error:blocked}
 if(action==='waiting')return {error:waiting}
 let session
 if(action==='generate'){
 let result
 try{
 result=await fetch('https://api.indmoney.com/generate/token',{method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(6500),
 headers:{'Content-Type':'application/json','x-api-key':id},body:JSON.stringify({mpin,totp:totp(secret,Date.now())})})
 }catch{await persist('cooldown',300);return {error:waiting}}
 if(!result.ok){
 if(result.status===429||result.status>=500||result.status===408){
 const retry=Number(result.headers?.get('retry-after'))
 await persist('cooldown',Math.max(result.status===429?3600:300,Number.isSafeInteger(retry)?retry:0))
 return {error:waiting}
 }
 await persist('blocked',0)
 return {error:blocked}
 }
 const data=await result.json().catch(()=>null)
 const expires=Number(data?.expires_in)*1000
 if(typeof data?.token!=='string'||!/^[!-~]+$/.test(data.token)||!Number.isSafeInteger(expires)||expires<=Date.now()||expires>Date.now()+30*3600000){
 await persist('cooldown',900)
 return {error:'INDmoney returned an unusable token or expiry. Renewal paused for 15 minutes.'}
 }
 session={token:data.token,expires,mode:'Automatic'}
 if(await persist(encrypt(key,session),Math.ceil((expires-Date.now())/1000))!==1)return {error:waiting}
 }else session=decrypt(key,action)
 if(!(session.expires>Date.now()+3000))return {error:waiting}
 memo={version,session,until:Math.min(Date.now()+60000,session.expires-3000)}
 return session
 }catch{return {error:unavailable}}
}
