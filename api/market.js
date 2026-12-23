import {brokerSession} from '../lib/indmoney.js'
import {authenticated,safePost} from '../lib/session.js'
import {day} from '../engine.mjs'
const cache=new Map()
async function cached(key,ms,fn){
 const hit=cache.get(key)
 if(hit?.until>Date.now())return hit.value
 const value=await fn()
 if(cache.size>100)cache.clear()
 cache.set(key,{until:Date.now()+ms,value})
 return value
}
const positive=x=>Number.isFinite(x)&&x>0
const codeOK=x=>/^(NSE|BSE|NFO|BFO)_\d+$/.test(x)
export function session(now){
 const d=new Date(now+19800000),m=d.getUTCHours()*60+d.getUTCMinutes()
 return d.getUTCDay()>0&&d.getUTCDay()<6&&m>=555&&m<930
}
export function parseIndices(csv){
 const names={'NIFTY50':'NIFTY 50','NIFTYBANK':'BANK NIFTY',BANKNIFTY:'BANK NIFTY',SENSEX:'SENSEX',BSESENSEX:'SENSEX',SPBSESENSEX:'SENSEX'}
 const map={}
 for(const line of csv.split(/\r?\n/)){
 const [ex,label,id]=line.replaceAll('"','').split(',').map(x=>x.trim())
 const name=names[label?.toUpperCase().replace(/[^A-Z0-9]/g,'')]
 if(!name||!/^\d+$/.test(id)||ex!==(name==='SENSEX'?'BSE':'NSE'))continue
 map[name]={name,id,code:(ex==='BSE'?'BIDX_':'NIDX_')+id,kind:'Index'}
 }
 return Object.values(map)
}
export function equityMaster(csv){
 const wanted=new Set(['TCS','ICICIBANK','ITC','LT','AXISBANK','KOTAKBANK','BHARTIARTL','MARUTI','SUNPHARMA','WIPRO','HCLTECH','ONGC'])
 const out={}
 const [header,...rows]=csv.replaceAll('"','').split(/\r?\n/)
 const cols=header.split(',').map(x=>x.trim().toUpperCase())
 const symbol=cols.indexOf('TRADING_SYMBOL'),code=cols.indexOf('SECURITY_ID'),series=cols.indexOf('SERIES')
 if(symbol<0||code<0)return out
 for(const line of rows){
 const fields=line.split(',')
 if(fields[0]?.trim()!=='NSE'||(series>=0&&fields[series]?.trim()!=='EQ'))continue
 const ticker=fields[symbol]?.trim().replace(/-EQ$/,'')
 const id=fields[code]?.trim()
 if(wanted.has(ticker)&&/^\d+$/.test(id)){out['NSE_'+id]=ticker;wanted.delete(ticker)}
 }
 return out
}
export function depth(q,code){
 const m=q.market_depth?.[code]||q.market_depth
 const d=m?.depth?.[0]||m?.[0]
 return {askQty:d?.sell?.quantity??d?.ask_quantity,bidQty:d?.buy?.quantity??d?.bid_quantity,bid:d?.buy?.price??d?.bid_price,ask:d?.sell?.price??d?.ask_price}
}
export function bars(rows,now){
 const end=Math.floor(now/60000)*60
 return [...new Map((rows||[]).filter(x=>positive(x.c)&&positive(x.ts)&&x.ts<end&&x.ts%60===0).map(x=>[x.ts,x])).values()].sort((a,b)=>a.ts-b.ts).slice(-375)
}
export default async function market(req,res){
 res.setHeader('Cache-Control','private, no-store')
 const fail=(n,error)=>res.status(n).json({error})
 if(!safePost(req)||!authenticated(req))return fail(401,'Sign in again.')
return serveMarket(req,res,fail)
}
export async function runnerMarket(tracked){
 const result=await serveMarket({body:{tracked}},{json:data=>data},(_,error)=>({error}))
 if(result.error)throw Error('Market data unavailable')
 return result
}
async function serveMarket(req,res,fail){
 const broker=await brokerSession()
 if(broker.error)return fail(503,broker.error)
 const token=broker.token
 const now=Date.now(),warnings=[],open=session(now)
 if(req.body?.history!==undefined&&(typeof req.body.history!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(req.body.history)))return fail(400,'Invalid date.')
 const check=req.body?.check===true,checks=[]
 const abort=AbortSignal.timeout(18000)
 let slot=0
 async function get(path,csv=false){
 const start=Math.max(performance.now(),slot)
 slot=start+225
 if(start>performance.now())await new Promise(resolve=>setTimeout(resolve,start-performance.now()))
 const u=new URL('https://api.indstocks.com/market/'+path)
 const key=[u.pathname.split('/market/')[1],u.searchParams.get('source'),u.searchParams.get('underlying'),u.searchParams.get('underlying-scrip')].filter(Boolean).join(' ')
 try{
 const result=await request(path,csv)
 const ok=csv?(path.endsWith('equity')?Object.keys(equityMaster(result)).length>0:parseIndices(result).length>=3):path.startsWith('historical')?Object.values(result).some(x=>x.candles?.length):path.startsWith('option-chain')?Object.keys(result.strikes||{}).length>0:path.startsWith('quotes')?Object.values(result).some(x=>positive(x.live_price)):path.includes('expiries')?result.length>0:result.instruments?.length>0
 checks.push({key,state:ok?'Received':'Empty or partial'})
 return result
 }catch(e){checks.push({key,state:'Failed'});throw e}
 }
 const reuse=(k,ms,fn)=>check?fn():cached(k,ms,fn)
 async function request(path,csv=false){
 const r=await fetch('https://api.indstocks.com/market/'+path,{headers:{Authorization:token},redirect:'error',signal:abort})
 if(!r.ok)throw Error([401,403].includes(r.status)?'Check INDmoney token and permissions.':r.status===429?'Rate limited. Retry later.':'Provider HTTP '+r.status)
 if(csv)return r.text()
 const x=await r.json()
 if(!x.data)throw Error('No provider data.')
 return x.data
 }
 async function attempt(label,fn,fallback){
 try{return await fn()}catch(e){
 warnings.push(label+' — '+(/^(Check INDmoney|Rate limited|Provider HTTP|No provider|Missing index|No expiry)/.test(e.message)?e.message:'Unavailable.'))
 return fallback
 }}
 const indices=await attempt('Index master',()=>reuse('indices',3600000,async()=>{
 const list=parseIndices(await get('instruments?source=index',true))
 if(!list.length)throw Error('Missing index identifiers.')
 return list
 }),[])
 if(indices.length<3)warnings.push('Some indices unavailable.')
 const names={NSE_3045:'SBI',NSE_2885:'Reliance',NSE_1333:'HDFC Bank',NSE_1594:'Infosys'}
 const additional=await attempt('Equity master',()=>reuse('equity'+day(),3600000,async()=>{
 const names=equityMaster(await get('instruments?source=equity',true))
 if(!Object.keys(names).length)throw Error('No provider data.')
 return names
 }),{})
 Object.assign(names,additional)
 const extra=(process.env.INDMONEY_CODES||'').split(',').map(x=>x.trim()).filter(x=>/^(NSE|BSE)_\d+$/.test(x)).slice(0,6)
 const equity=[...new Set([...Object.keys(names),...extra])].map(code=>({code,name:names[code]||code,kind:'Equity',lot:1}))
 if(req.body?.history){
 const last=Date.parse(req.body.history+'T00:00:00+05:30')
 if(!Number.isFinite(last)||last>Date.parse(day()+'T00:00:00+05:30')||now-last>730*86400000)return fail(400,'Choose a completed week within the last two years.')
 const benchmark=indices.find(x=>x.name==='NIFTY 50')
 const group=Number(req.body.group||0)
 if(!Number.isInteger(group)||group<0||group>5)return fail(400,'Invalid equity group.')
 const basket=equity.slice(group*4,group*4+4)
 if(!basket.length)return fail(400,'No stocks available in this group.')
 const ids=basket.map(x=>x.code)
 const dailyCodes=benchmark?[...ids,benchmark.code]:ids
 const history=await attempt('Minute history',()=>get('historical/1minute?scrip-codes='+dailyCodes.join(',')+'&start_time='+(last-7*86400000)+'&end_time='+last),{})
 const daily={}
 for(const [from,to] of [[400,350],[350,0]]){
 const batch=await attempt('Daily history',()=>get('historical/1day?scrip-codes='+dailyCodes.join(',')+'&start_time='+(last-from*86400000)+'&end_time='+(last-to*86400000)),{})
 for(const code of dailyCodes)(daily[code]??=[]).push(...(batch[code]?.candles||[]))
 }
 const sorted=xs=>[...new Map((xs||[]).filter(x=>positive(x.ts)&&positive(x.c)&&x.ts*1000<last).map(x=>[x.ts,x])).values()].sort((a,b)=>a.ts-b.ts)
 const stocks=basket.map(x=>({...x,bars:sorted(history[x.code]?.candles),daily:sorted(daily[x.code])})).filter(x=>x.bars.length)
 if(!stocks.length)return fail(502,warnings.join(' ')||'No minute candles available.')
 if(stocks.length<basket.length||stocks.some(x=>x.daily.length<220)||!benchmark||!daily[benchmark.code]?.length)warnings.push('Incomplete historical coverage. Some strategies may be unavailable.')
 return res.json({stocks,indexBars:sorted(history[benchmark?.code]?.candles),indexDaily:sorted(daily[benchmark?.code]),warnings})
 }
 const tracked=(Array.isArray(req.body?.tracked)?req.body.tracked:[]).slice(0,75).filter(x=>typeof x==='string'&&codeOK(x))
 const base=[...indices,...equity]
 const codes=[...new Set([...base.map(x=>x.code),...tracked])]
 const full=xs=>get('quotes/full?scrip-codes='+xs.join(','))
 const quotes=attempt('Prices',()=>full(codes),{})
 const options=Promise.all([['NIFTY','NIFTY 50','NSE'],['BANKNIFTY','BANK NIFTY','NSE'],['SENSEX','SENSEX','BSE']].map(([symbol,benchmark,exchange])=>attempt(symbol+' options',async()=>{
 const idx=indices.find(i=>i.name===benchmark)
 if(!idx)throw Error('Missing index identifier.')
 const query='underlying='+symbol+'&segment=DERIVATIVE&instrument_type=OPTIDX'
 const expiry=await reuse('expiry'+symbol+day(),900000,async()=>{
 const dates=await get('instruments/expiries?underlying='+symbol+'&segment=DERIVATIVE')
 const date=dates.find(x=>/^\d{4}-\d\d-\d\d$/.test(x)&&x>day())
 if(!date)throw Error('No expiry beyond today.')
 return date
 })
 const [chain,lot]=await Promise.all([
 get('option-chain?exchange='+exchange+'&segment=INDEX&underlying-scrip='+idx.id+'&expiry='+expiry+'&strike_count=6'),
 reuse('lot'+symbol+expiry,3600000,async()=>{
 const list=(await get('instruments/search?'+query+'&expiry='+expiry+'&page_size=100')).instruments
 const lots=new Set(list.filter(x=>x.expiry===expiry).map(x=>x.lot_size))
 if(lots.size!==1||!Number.isInteger([...lots][0])||![...lots].every(positive))throw Error()
 return [...lots][0]
 })])
 if(chain.expiry!==expiry||!positive(chain.underlying_ltp))throw Error()
 const rows=[];let call=0,put=0,pairs=0
 for(const [strike,pair] of Object.entries(chain.strikes)){
 if(!positive(+strike))continue
 if(positive(pair.ce?.oi)&&positive(pair.pe?.oi)){call+=pair.ce.oi;put+=pair.pe.oi;pairs++}
 for(const side of ['ce','pe']){
 const x=pair[side]
 if(!x||!positive(x.last_price)||!/^\d+$/.test(x.security_id))continue
 rows.push({benchmark,code:(exchange==='BSE'?'BFO_':'NFO_')+x.security_id,kind:'Option',name:benchmark.replace(' 50','')+' '+Number(strike)+' '+side.toUpperCase(),expiry,lot,p:x.last_price,prev:x.previous_close_price,bid:x.top_bid_price,ask:x.top_ask_price,side,previousOI:x.previous_oi,oi:x.oi,volume:x.volume,iv:x.iv,theta:x.greeks?.theta,gamma:x.greeks?.gamma,vega:x.greeks?.vega,askQty:x.top_ask_quantity,bidQty:x.top_bid_quantity,delta:x.greeks?.delta,distance:Math.abs(+strike-chain.underlying_ltp)})
 }}
 if(!rows.length)throw Error()
 for(const row of rows)row.pcr=pairs>=3?put/call:null
 return rows.sort((a,b)=>a.distance-b.distance).slice(0,12)
 },[]))).then(groups=>groups.flat())
 if(check)await attempt("LTP",()=>get("quotes/ltp?scrip-codes=NSE_3045"),{})
 const [book,legs]=await Promise.all([quotes,options])
 const items=[...base,...tracked.filter(code=>!codes.slice(0,base.length).includes(code)&&!legs.some(a=>a.code===code)).map(code=>({code,name:code,kind:'Tracked'}))].flatMap(meta=>{
 const q=book[meta.code]
 return positive(q?.live_price)?[{...meta,p:q.live_price,prev:q.prev_close,volume:q.volume,...depth(q,meta.code)}]:[]
 }).concat(legs)
 if(!items.length&&!check)return fail(502,warnings.join(' ')||'No usable prices.')
 if(items.length<base.length+legs.length)warnings.push('Some quotes are missing.')
 const history={},daily={}
 const dailyRequest=async()=>{
 const ids=items.filter(x=>x.kind==='Equity'||x.name==='NIFTY 50').map(x=>x.code)
 const end=Date.parse(day()+'T00:00:00+05:30')
 for(let i=0;i<ids.length;i+=5){
 const group=ids.slice(i,i+5)
 const response=await attempt('Daily candles',()=>reuse('daily'+day()+group.join(','),3600000,async()=>{
 const out={}
 for(const [from,to] of [[390,360],[360,0]]){
 const block=await get('historical/1day?scrip-codes='+group.join(',')+'&start_time='+(end-from*86400000)+'&end_time='+(end-to*86400000))
 for(const code of group)(out[code]??={candles:[]}).candles.push(...(block[code]?.candles||[]))
 }
 return out
 }),{})
 for(const code of group){
 const list=(response[code]?.candles||[]).filter(x=>positive(x.ts)&&x.ts*1000<end&&x.h>=x.c&&x.c>=x.l&&x.l>0)
 daily[code]=[...new Map(list.map(x=>[x.ts,x])).values()].sort((a,b)=>a.ts-b.ts)
 }
 }
 }
 const dailyDone=open||check?dailyRequest():null
 if(check||open&&now-Date.parse(day()+'T09:15:00+05:30')>=60000){
 const end=Math.floor(now/60000)*60000
 const ids=check?['NSE_3045']:[...new Set([...tracked,...items.map(x=>x.code)])]
 for(let i=0;i<ids.length;i+=5){
 const group=ids.slice(i,i+5)
 const data=await attempt('Candles',()=>reuse('bars'+end+group.join(','),60000,()=>get('historical/1minute?scrip-codes='+group.join(',')+'&start_time='+(check?end-4*86400000:Math.max(end-375*60000,Date.parse(day()+'T09:15:00+05:30')))+'&end_time='+end)),{})
 for(const code of group)history[code]=bars(data[code]?.candles,now)
 }
 }
 await dailyDone
 for(const item of items){item.bars=history[item.code]||[];item.daily=daily[item.code]||[]}
 if(open&&items.some(a=>a.kind==='Equity'&&!a.daily.length))warnings.push('Daily history incomplete. Some rules paused.')
 return res.json({background:Boolean(process.env.QSTASH_TOKEN?.trim()),broker:{mode:broker.mode,expires:broker.expires},now,open,checks,baskets:equity.map(x=>x.name),items:check?[]:items,warnings:[...new Set(warnings)]})
}
