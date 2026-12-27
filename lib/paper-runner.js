import {analyse} from '../reports.mjs'
import {briefKeys} from './briefings.js'
import {deflateSync,inflateSync} from 'node:zlib'
import {randomUUID} from 'node:crypto'
import {dayOf,forward,settle} from '../lab.mjs'
import {ready} from '../signals.mjs'
import {command} from './redis.js'
import {dayContextKey,newDayTrader,dayCycle,dayReport} from './day-trader.js'
import {readDayReview} from './day-review.js'
const base='{laxmi}:runner:'
export const keys=['state','lease','status','paused','enabled'].map(x=>base+x)
const pack=x=>deflateSync(JSON.stringify(x)).toString('base64')
const unpack=x=>x?JSON.parse(inflateSync(Buffer.from(x,'base64')).toString()):{active:[],recent:[],past:[],carry:{},minute:-1}
const save=`
if redis.call('GET',KEYS[2])~=ARGV[1] then return 0 end
if (redis.call('GET',KEYS[4]) or '0')~=ARGV[4] then return 0 end
for i=5,#ARGV,3 do
 redis.call('HSET',KEYS[7],ARGV[i],ARGV[i+2])
 redis.call('ZADD',KEYS[6],ARGV[i+1],ARGV[i])
end
redis.call('SET',KEYS[1],ARGV[2])
redis.call('SET',KEYS[3],ARGV[3])
redis.call('DEL',KEYS[2])
return 1`
const release=`if redis.call('GET',KEYS[1])==ARGV[1] then
 if ARGV[2]~='' then redis.call('SET',KEYS[2],ARGV[2]) end
 redis.call('DEL',KEYS[1]) end return 1`
export function windowAt(now){
 const ist=new Date(now+19800000),m=ist.getUTCHours()*60+ist.getUTCMinutes()
 if(!ist.getUTCDay()||ist.getUTCDay()===6||m<555||m>934)return 'idle'
 return m>=930?'close':'scan'
}
export function cycle(state,items,t,paused){
 const changed=[],today=dayOf(t),closing=windowAt(t)==='close'
 const previous=new Map(state.active.map(r=>[r.id,r.end]))
 const map=new Map(items.map(x=>[x.code,x]))
 const assets=items.filter(a=>a.kind!=='Tracked').map(a=>({...a,id:a.code+(a.expiry?'_'+a.expiry:'')}))
 for(const r of state.active){
 if(r.end)continue
 if(closing||dayOf(r.start)!==today){settle(r,t,null,'Unobserved close');continue}
 const raw=map.get(r.code)
 if(raw?.kind==='Tracked'&&(!r.expiry||r.expiry>today)&&!assets.some(a=>a.id===r.asset))
 assets.push({...raw,id:r.asset,expiry:r.expiry,lot:r.lot,name:r.name,kind:'Tracked'})
 }
 const eligible=assets.filter(a=>ready(a,t)&&(!a.expiry||a.expiry>today))
 if(!closing)forward(state.active,assets,eligible,t,paused,state.carry,state.past,false,1,(process.env.PAPER_TRIAL_STRATEGIES||'').split(',').map(x=>x.trim()))
 for(const r of state.active){
 if(!previous.has(r.id)){
 const a=assets.find(a=>a.id===r.asset)
 Object.assign(r,{code:a.code,lot:a.lot,expiry:a.expiry,runner:true})
 }
 if(!previous.has(r.id)||previous.get(r.id)!==r.end)changed.push(r)
 }
 state.active=state.active.filter(r=>{
 if(!r.end)return true
 if(r.funded&&dayOf(r.start)===today)return true
 if(r.funded)state.carry[r.source]=(state.carry[r.source]||0)+(r.pnl||0)
 if(r.funded){
 const {source,start,end,pnl,version,gross,fees,brokerage,regime,gap,ambiguous,recovered,partialFill}=r
 state.past.push({reserve:!Number.isFinite(pnl)?Math.max(0,r.cost):undefined,charges:source==='Master'?r.charges:undefined,source,start,end,pnl,version,gross,fees,brokerage,regime,gap,ambiguous,recovered,partialFill,archived:true,funded:true})
 }else if(r.source==='Master'){
 const daily=(state.skips??={})[dayOf(r.start)]??={}
 daily[r.reason]=(daily[r.reason]||0)+1
 }
 return false
 })
 state.past=state.past.filter(r=>(r.start>=t-(r.source==='Master'||r.source==='Selective'?370:90)*86400000||!Number.isFinite(r.pnl))&&r.funded)
 const latest=new Map(state.active.map(r=>[r.id,r]))
 state.recent=[...changed.slice().reverse(),...state.recent.filter(r=>!changed.some(x=>x.id===r.id))].slice(0,150).map(r=>latest.get(r.id)||r)
 for(const d of Object.keys(state.skips||{}))if(d<dayOf(t-370*86400000))delete state.skips[d]
 state.minute=Math.floor(t/60000)
 return {changed,status:{time:t,phase:closing?'Session closed':eligible.length?'Scanning':'Waiting for fresh quotes',eligible:eligible.length,open:state.active.filter(x=>!x.end&&x.funded).length}}
}
export async function report(){
 const [data,last,paused,enabled,context,...briefings]=await command(['MGET',keys[0],keys[2],keys[3],keys[4],dayContextKey,...briefKeys])
 const state=unpack(data)
 const insights=analyse([...state.past,...state.active],Date.now(),state.carry,state.skips)
 const dayTrader=dayReport(state.dayTrader,!!enabled,context?JSON.parse(context):null)
 dayTrader.review=await readDayReview(state.dayTrader??dayTrader,command)
 return {insights,briefings:briefings.filter(Boolean).map(x=>JSON.parse(x)),last:last?JSON.parse(last):null,paused:paused==='1',enabled:!!enabled,records:state.recent,ranking:insights.ranking,dayTrader}
}
export async function runTick(load,redis=command,clock=Date.now,onDayEntry){
 const now=clock(),phase=windowAt(now)
 if(phase==='idle')return 'idle'
 const nonce=randomUUID()
 if(await redis(['SET',keys[1],nonce,'NX','EX',55])!=='OK')return 'busy'
 let committed=false,failed=''
 try{
 const [data,pause,enabled]=await redis(['MGET',keys[0],keys[3],keys[4]])
 if(!enabled)return 'disabled'
 const state=unpack(data)
 if(state.minute>=Math.floor(now/60000))return 'duplicate'
 const tracked=[...new Set([...state.active.filter(r=>!r.end).map(r=>r.code),...(state.dayTrader?.positions||[]).filter(r=>!r.unresolved).map(r=>r.code)])]
 const result=phase==='scan'?await load(tracked):{items:[],warnings:[]}
 const t=clock()
 if(t-now>30000||windowAt(t)==='idle')throw Error('Late scan')
 const {changed,status}=cycle(state,result.items,t,pause==='1')
 state.dayTrader??=newDayTrader()
 const dayChanged=dayCycle(state.dayTrader,result.items,t,true,pause==='1')
 status.warnings=result.warnings?.length||0
 const updates=changed.flatMap(r=>['server:'+r.id,String(r.start),JSON.stringify({payload:r,endTime:r.end})])
 // Keep the bot journal independent of existing strategy reports.
 const dayUpdates=dayChanged.flatMap(r=>['day-trader:'+r.id,String(r.start),JSON.stringify({payload:r,endTime:r.end})])
 const saved=await redis(['EVAL',save,7,...keys,'{laxmi}:timeline','{laxmi}:events',nonce,pack(state),JSON.stringify(status),pause||'0',...updates,...dayUpdates])
 if(saved!==1)throw Error('State changed')
 committed=true
 const entry=dayChanged.find(p=>p.start===t&&!p.end&&!p.unresolved)
 if(entry)onDayEntry?.(entry)
 return status.phase
 }catch{
 failed=JSON.stringify({phase:'Scan failed · check INDmoney and Redis',time:clock()})
 throw Error('Scan failed')
 }finally{
 if(!committed)await redis(['EVAL',release,2,keys[1],keys[2],nonce,failed])
 }
}
