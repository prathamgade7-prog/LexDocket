import {brief} from '../lib/briefings.js'
import {createHmac,timingSafeEqual} from 'node:crypto'
import {authenticated,safePost,configured} from '../lib/session.js'
import {connection,command} from '../lib/redis.js'
import {keys,report,runTick} from '../lib/paper-runner.js'
import {runnerMarket} from './market.js'
import {refreshDayContext} from '../lib/day-context.js'
import {saveDayReview} from '../lib/day-review.js'
function signature(){
 return createHmac('sha256',process.env.JWT_SECRET).update('laxmi:paper-scan:v1').digest('hex')
}
function valid(req){
 if(req.method!=='POST'||!configured())return false
 const value=req.headers['x-laxmi-runner']
 return typeof value==='string'&&/^[0-9a-f]{64}$/.test(value)&&timingSafeEqual(Buffer.from(value),Buffer.from(signature()))
}
export async function schedule(){
 const host=process.env.VERCEL_PROJECT_PRODUCTION_URL||process.env.LAXMI_PRODUCTION_HOST
 if(!/^[a-z0-9-]+\.vercel\.app$/i.test(host||''))throw Error('host')
 const base=(process.env.QSTASH_URL||'https://qstash.upstash.io').trim().replace(/\/$/,'')
 if(!/^https:\/\/qstash(?:-[a-z0-9-]+)?\.upstash\.io$/.test(base))throw Error('url')
 const id='laxmi-paper-'+host.split('.')[0].slice(0,40)
 const response=await fetch(base+'/v2/schedules/https://'+host+'/api/runner',{
 method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000),
 headers:{Authorization:'Bearer '+process.env.QSTASH_TOKEN.trim(),'Content-Type':'application/json',
 'Upstash-Schedule-Id':id,'Upstash-Forward-X-Laxmi-Runner':signature(),
 'Upstash-Cron':'* 3-10 * * 1-5','Upstash-Retries':'0'},body:'{}'})
 if(!response.ok||!(await response.json()).scheduleId)throw Error('schedule')
 return id
}
// Called by the production build and by the existing repair action.
export async function provisionRunner({redis=command,install=schedule,env=process.env}={}){
 if(!env.INDMONEY_CLIENT_ID||!env.INDMONEY_MPIN||!env.INDMONEY_TOTP_SECRET)throw Error('Complete automatic INDmoney renewal first.')
 await redis(['PING'])
 const id=await install()
 await redis(['SET',keys[4],id])
 return id
}
export default async function runner(req,res){
 res.setHeader('Cache-Control','private, no-store')
 const fail=(status,error)=>res.status(status).json({error})
 const scheduled=valid(req)
 if(!scheduled&&(!safePost(req)||!authenticated(req)))return fail(401,'Sign in again.')
 if(process.env.VERCEL_ENV&&process.env.VERCEL_ENV!=='production')return fail(403,'Use your production deployment.')
 if(!process.env.QSTASH_TOKEN?.trim())return fail(503,'Add QSTASH_TOKEN in Vercel Production and redeploy.')
 if(!connection())return fail(503,'Connect Upstash Redis to enable background scans.')
 try{
 if(scheduled){
 let dayEntry
 const status=await runTick(runnerMarket,command,Date.now,entry=>{dayEntry=entry})
 const now=Date.now()
 await Promise.allSettled([brief(now,report,command),refreshDayContext(now,command),saveDayReview(dayEntry,command)])
 return res.json({status})
 }
 const op=req.body?.op
 if(op==='enable'){
 if(!process.env.INDMONEY_CLIENT_ID||!process.env.INDMONEY_MPIN||!process.env.INDMONEY_TOTP_SECRET)return fail(503,'Complete automatic INDmoney renewal first.')
 try{await provisionRunner()}catch{return fail(502,'Check QSTASH_TOKEN, QSTASH_URL, Redis and the production domain.')}
 }else if(op==='pause'||op==='resume'){
 await command(['SET',keys[3],op==='pause'?'1':'0'])
 }else if(op!=='status')return fail(400,'Invalid action.')
 return res.json(await report())
 }catch{return fail(503,'Runner unavailable. Check Redis and market data.')}
}
