import {createHmac,randomBytes,scryptSync,timingSafeEqual} from 'node:crypto'
const enc=obj=>Buffer.from(JSON.stringify(obj)).toString('base64url')
const header=enc({alg:'HS256',typ:'JWT'})
const sign=value=>createHmac('sha256',process.env.JWT_SECRET).update(value).digest('base64url')
const equal=(a,b)=>Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b))
const now=()=>Math.floor(Date.now()/1000)
export const configured=()=>process.env.JWT_SECRET?.length>=32&&/^[a-f0-9]{32}:[a-f0-9]{128}$/.test(process.env.LOGIN_HASH||'')
export function validPassword(name,password){
 const [salt,expected]=process.env.LOGIN_HASH.split(':')
 return typeof password==='string'&&password.length<=256&&equal(scryptSync(password,salt,64).toString('hex'),expected)&&name==='Pratham'
}
export function cookie(clear=false){
 const iat=now(),data=header+'.'+enc({sub:'Pratham',iss:'laxmi',iat,exp:iat+28800,jti:randomBytes(16).toString('hex')})
 return 'laxmi_session='+(clear?'':data+'.'+sign(data))+'; HttpOnly; SameSite=Strict; Path=/; Max-Age='+(clear?0:28800)+(process.env.VERCEL||process.env.NODE_ENV==='production'?'; Secure':'')
}
export function authenticated(req){
 if(!configured())return false
 const token=req.headers.cookie?.match(/(?:^|;\s*)laxmi_session=([^;]+)/)?.[1]||''
 const [h,p,s,extra]=token.split('.')
 if(h!==header||!p||!s||extra!==undefined||!equal(sign(h+'.'+p),s))return false
 try{
 const c=JSON.parse(Buffer.from(p,'base64url'))
 return c.sub==='Pratham'&&c.iss==='laxmi'&&c.iat<=now()&&c.exp===c.iat+28800&&c.exp>now()
 }catch{return false}
}
export function safePost(req){
 return req.method==='POST'&&req.headers['x-laxmi']==='1'&&(!req.headers['sec-fetch-site']||req.headers['sec-fetch-site']==='same-origin')
}
