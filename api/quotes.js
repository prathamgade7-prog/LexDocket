import {brokerSession} from '../lib/indmoney.js'
import {authenticated,safePost} from '../lib/session.js'
export default async function quotes(req,res){
 res.setHeader('Cache-Control','private, no-store')
 const fail=(status,error)=>res.status(status).json({error})
 if(!safePost(req)||!authenticated(req))return fail(401,'Sign in again.')
 const broker=await brokerSession()
 if(broker.error)return fail(503,broker.error)
 const token=broker.token
 const codes=(process.env.INDMONEY_CODES||'NSE_3045').split(',').map(x=>x.trim())
 if(codes.length>20||codes.some(c=>!(/^[A-Z]+_\d+$/.test(c))))return fail(503,'Invalid INDMONEY_CODES. Use comma-separated codes like NSE_3045.')
 try{
 const r=await fetch('https://api.indstocks.com/market/quotes/ltp?scrip-codes='+encodeURIComponent(codes.join(',')),{headers:{Authorization:token},signal:AbortSignal.timeout(6000),redirect:'error'})
 if([401,403].includes(r.status))return fail(502,'INDmoney rejected access. Check token expiry and market data permissions.')
 if(r.status===429)return fail(429,'INDmoney rate limit reached. Retry later.')
 if(!r.ok)return fail(502,'INDmoney returned HTTP '+r.status+'. Check instrument codes and API access.')
 const {data}=await r.json()
 const rows=codes.map(code=>({code,price:data?.[code]?.live_price}))
 if(rows.some(x=>!Number.isFinite(x.price)||x.price<=0))return fail(502,'Incomplete prices. Check INDMONEY_CODES against the instrument master.')
 return res.json(rows)
 }catch{return fail(502,'INDmoney did not return a usable response. Retry shortly.')}
}
