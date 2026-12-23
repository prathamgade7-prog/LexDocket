import {analyse,dashboard,experiment} from './reports.mjs'
let range='Today'
import {capture,forward,rank,replayChains,replayHistory,dayOf} from './lab.mjs'
import {label} from './strategies.mjs'
const key='laxmi.lab.1'
const book=JSON.parse(localStorage.getItem(key)||'[]')
let baskets=[]
export function setBaskets(names){if(Array.isArray(names))baskets=names}
const synced=new Map()
let state='Local storage',syncing=false,retry=0,lastFrame=0,storeWarning='',tab='Reports',report=null,period='',busy=false
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
const money=x=>Number.isFinite(x)?'₹'+x.toLocaleString('en-IN',{maximumFractionDigits:2}):'—'
const date=t=>new Date(t).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})
const btn=(id,title)=>'<button type="button" class="soft" data-lab="'+id+'">'+title+'</button>'
const db=typeof indexedDB!=='undefined'?new Promise(resolve=>{
 const req=indexedDB.open('laxmi-replay',1)
 req.onupgradeneeded=()=>req.result.createObjectStore('frames',{keyPath:'time'})
 req.onsuccess=()=>resolve(req.result)
 req.onerror=()=>resolve(null)
}):Promise.resolve(null)
async function archive(items,t){
 const base=await db
 if(!base||!items.some(x=>x.kind==='Option'))return
 const bucket=Math.floor(t/60000)
 if(bucket===lastFrame)return
 lastFrame=bucket
 const tx=base.transaction('frames','readwrite')
 tx.onabort=()=>{storeWarning='Chain archive full or unavailable.'}
 const table=tx.objectStore('frames')
 table.put(capture(items,t))
 table.delete(IDBKeyRange.upperBound(t-14*86400000))
}
function frames(base,day){
 const start=Date.parse(day+'T00:00:00+05:30')
 return new Promise((resolve,reject)=>{
 const q=base.transaction('frames').objectStore('frames').getAll(IDBKeyRange.bound(start,start+86400000,true,true))
 q.onsuccess=()=>resolve(q.result)
 q.onerror=()=>reject(Error('Archive unavailable'))
 })
}
export const extraCodes=()=>[...new Set(book.filter(r=>!r.end).map(r=>r.asset.split('_').slice(0,2).join('_')))]
async function call(route,body){
 const response=await fetch('/api/'+route,{method:'POST',headers:{'Content-Type':'application/json','X-Laxmi':'1'},body:JSON.stringify(body),signal:AbortSignal.timeout(22000)})
 const data=await response.json()
 if(!response.ok)throw Error(data.error||'Request failed')
 return data
}
export async function sync(account){
 if(syncing||Date.now()<retry)return
 syncing=true
 try{
 const records=[...book.map(r=>({event_id:'auto:'+r.id,occurred:r.start,payload:r})),...account.fills.map(f=>({event_id:'manual:'+f.time+':'+f.id+':'+f.side,occurred:f.time,payload:{...f,name:account.meta[f.id]?.name||f.id}}))]
 const pending=records.filter(r=>synced.get(r.event_id)!==(r.payload.end||1))
 for(let i=0;i<pending.length;i+=100){
 const rows=structuredClone(pending.slice(i,i+100))
 await call('journal',{rows})
 for(const r of rows)synced.set(r.event_id,r.payload.end||1)
 state='Redis synced'
 }
 }catch(e){state='Local only · '+e.message;retry=Date.now()+60000}
 finally{syncing=false}
}
export function record(account,items,eligible,t){
 const before=book.length,opened=book.filter(r=>!r.end).length
 if(!serverMode)forward(book,items,eligible,t,account.lock)
 for(const a of eligible)if(book.some(r=>!r.end&&r.asset===a.id))account.meta[a.id]={code:a.code,kind:a.kind,name:a.name,expiry:a.expiry,lot:a.lot}
 if(opened||before!==book.length||opened!==book.filter(r=>!r.end).length){
 try{localStorage.setItem(key,JSON.stringify(book))}catch{storeWarning='Browser storage full. Local history is not saving.'}
 }
 archive(items,t).catch(()=>{storeWarning='Recording unavailable'})
 sync(account)
}
function table(records,historical=false,chains=false,rows=null){
 let n=0
 return (rows||rank(records.filter(r=>r.version==='2.0'))).map(r=>{
 const option=['S10','S11','S12','S13'].includes(r.source)
 const missing=historical&&option&&!chains
 const eligible=r.qualified&&!historical
 const name=(eligible?'#'+(++n)+' · ':'')+label(r.source)
 return '<article><div class="row"><b>'+name+'</b><strong class="'+(r.net<0?'red':'green')+'">'+(missing?'No archive':money(r.net))+'</strong></div>'+
 '<small>'+(missing?'Needs recorded chain data':(historical?(option?'Recorded chains':'Equity candles'):eligible?'Ranked':'Provisional')+' · '+r.signals+' signals · '+r.open+' open · '+r.missing+' unresolved')+'</small>'+
 (r.count?'<div class="metrics"><div><small>Closed</small>'+r.count+'</div><div><small>Wins / losses</small>'+r.wins+' / '+r.losses+'</div><div><small>Win rate</small>'+Math.round(r.wins*100/r.count)+'%</div><div><small>Drawdown</small>'+money(r.dd)+'</div></div><p>Profit '+money(r.profit)+' · Loss '+money(r.loss)+' · Average '+money(r.net/r.count)+'</p><small>Positive days '+r.positive+' / '+r.days+' · Score '+r.score+' · Profit factor '+(r.pf??'—')+' · Costs '+money(r.fees)+' · '+r.gaps+' gaps</small>':'')+'</article>'
 }).join('')
}
function entry(r){
 return '<article><b>'+esc(r.source||'Manual')+' '+esc(r.version||'legacy')+' '+esc(r.sources?.join(', '))+' · '+esc(r.name)+'</b><small>'+esc(date(r.time||r.start))+' IST</small>'+
 (r.side?esc(r.side)+' × '+esc(r.q)+' at '+money(r.price)+' · '+money(r.profit):
 '<p>'+esc(r.reason?'Watch only · '+r.reason:'Auto paper')+' · '+esc(r.outcome||'Open')+'</p>Entry '+money(r.entry)+' · Stop '+money(r.stop)+' · Target '+money(r.target)+'<br>Exit '+money(r.exit)+' · P&L '+money(r.pnl)+' · Charges '+money(r.fees))+'</article>'
}
let limit=30
export function panel(manual){
 const tabs=['Reports','Ranking','Signals','Backtest','Manual']
 const controls='<div class="chips">'+tabs.map(t=>btn(t,t).replace('class="soft"','class="'+(tab===t?'on':'')+'"')).join('')+'</div>'
 const history=serverMode?(remote?.records||[]):book
 const header='<section class="stats">'+controls+'<small>'+esc(state)+' '+esc(storeWarning)+'</small><p>'+esc(workerText())+'</p>'
 if(tab==='Reports')return header+dashboard(serverMode?remote?.insights:analyse(history),range,btn,remote?.briefings)+'</section>'
 if(tab==='Manual')return header+'</section>'+manual
 if(tab==='Signals')return header+'<h2>Signal outcomes</h2><p>Watch-only signals are measured separately and excluded from rankings.</p>'+(serverMode?history.slice(0,limit):history.slice(-limit).reverse()).map(entry).join('')+(history.length>limit?btn('more','More'):'')+'</section>'
 if(tab==='Backtest')return header+'<h2>Historical replay</h2><p>Choose the end of a seven-day period. Choose an equity group. Recorded options are evaluated separately. Separate from forward results.</p>'+btn('run','Choose dates')+(report?'<p>'+esc(period)+'</p>'+experiment(report.equities,report.trial)+(report.chains?'<h3>Options only</h3>'+experiment(report.options,report.optionTrial):'')+table(report.trades,true,report.chains):'')+'</section>'
 return header+'<h2>Auto paper rankings</h2><p>₹1 lakh per strategy · Independent of your manual portfolio. '+(serverMode?'Server results · 90 days.':'Keep this page visible.')+' New entries stop at 3:25 pm IST.</p><details><summary>How ranking works</summary>Weighted score using expectancy (25%), drawdown (20%), profit factor and positive days (15% each), return relative to drawdown and recent 30% net (10% each), and trading costs (5%). v2 results only. A rank requires 30 closed trades across 10 sessions and no detected gaps or unresolved closes. This is a screening threshold, not proof of profitability. Open P&L is excluded.</details>'+table(history.filter(r=>dayOf(r.start)>=dayOf(Date.now()-89*86400000)),false,false,serverMode?remote?.ranking:null)+'</section>'
}
let remote=null,remoteProblem='',nextCheck=0,serverMode=false
export function workerText(){
 if(remoteProblem)return remoteProblem
 if(!serverMode)return 'Browser only · Enable background scans in Settings'
 if(!remote?.enabled)return 'Automatic scans paused · Enable background scans in Settings'
 const last=remote.last
 const ist=new Date(Date.now()+19800000)
 const minute=ist.getUTCHours()*60+ist.getUTCMinutes()
 const expected=ist.getUTCDay()>=1&&ist.getUTCDay()<=5&&minute>=556&&minute<930
 const stale=expected&&(!last||Date.now()-last.time>150000)
 return (remote.paused?'Auto entries paused':'Background schedule enabled')+(stale?' · Scan overdue':'')+
 (last?' · '+last.phase+' · '+date(last.time)+' IST'+(last.warnings?' · Partial data':''):' · Waiting for first market scan')
}
export async function pollWorker(configured){
 serverMode=!!configured
 if(!serverMode||Date.now()<nextCheck)return
 nextCheck=Date.now()+45000
 try{remote=await call('runner',{op:'status'});remoteProblem=''}catch(e){remoteProblem=e.message}
}
function workerControls(){
 return '<h3>Background paper trading</h3><p>'+esc(workerText())+'</p>'+
 '<p>All 17 strategies · Every minute during regular hours. Manual orders and custom alerts still need this tab.</p>'+
 btn('worker-enable',remote?.enabled?'Repair schedule':'Enable background scans')+
 btn('worker-status','Check last scan')+
 (remote?.enabled?btn(remote.paused?'worker-resume':'worker-pause',remote.paused?'Resume auto entries':'Pause auto entries'):'')+'<hr>'
}

export function controls(){
 return '<hr>'+workerControls()+'<h3>Connections</h3><p>'+esc(state)+'</p>'+btn('verify','Check INDmoney endpoints')+btn('cloud','Check Redis & view history')+btn('cloudrank','Cloud rankings')+'<small>Automatic entries use separate virtual accounts. Use the background controls to pause server entries.</small>'
}
let offset=0
export async function action(id,modal,redraw){
 if(id.startsWith('period-')){range=id.slice(7);redraw();return}
 if(id==='more'){limit+=30;redraw();return}
 if(['Reports','Ranking','Signals','Backtest','Manual'].includes(id)){tab=id;redraw();return}
 const show=(title,body)=>{modal.innerHTML='<div class="row"><h2>'+title+'</h2><button data-live="dismiss">Close</button></div>'+body;if(!modal.open)modal.showModal()}
 if(id.startsWith('worker-')){
 const op=id.slice(7)
 try{
 show('Background scans','Checking the server…')
 remote=await call('runner',{op});serverMode=true;remoteProblem=''
 redraw()
 show('Background scans','<p>'+esc(workerText())+'</p>')
 }catch(e){show('Background scans','<p>'+esc(e.message)+'</p>')}
 return
 }
 if(id==='run'){
 show('Backtest','<label>Equity group<select id="group">'+Array.from({length:Math.max(1,Math.ceil(baskets.length/4))},(_,i)=>'<option value="'+i+'">'+esc(baskets.slice(i*4,i*4+4).join(', ')||'Core equities')+'</option>').join('')+'</select></label><label>End date (excluded, IST)<input type="date" id="end" max="'+dayOf(Date.now())+'" value="'+dayOf(Date.now())+'"></label><p>One-minute bars. Next open fills, 0.05% slippage each side, model fees and stop first on ambiguous bars. S10–S13 need recorded chain minutes. Local chain archive retains 14 days.</p>'+btn('execute','Run replay'))
 return
 }
 if(busy)return
 busy=true
 try{
 const end=modal.querySelector('#end')?.value,group=modal.querySelector('#group')?.value
 show('Checking…','<p>Reading available data.</p>')
 if(id==='execute'){
 if(!end)throw Error('Choose an end date.')
 const data=await call('market',{history:end,group})
 const equities=replayHistory(data),trial=replayHistory(data,1.1),all=[],base=await db
 let count=0
 if(base)for(let i=7;i>=1;i--){
 const list=await frames(base,dayOf(Date.parse(end)-i*86400000))
 count+=list.length
 all.push(...list)
 }
 const options=replayChains(all),optionTrial=replayChains(all,1.1)
 report={equities,trial,options,optionTrial,trades:[...equities,...options],chains:count}
 period='Week ending before '+end+' · '+data.stocks.map(x=>x.name).join(', ')+' · '+count+' archived minutes. '+data.warnings.join(' ')
 tab='Backtest';modal.close();redraw()
 }else if(id==='verify'){
 const data=await call('market',{check:true})
 show('INDmoney checks','<p>Read-only requests · '+esc(data.warnings.join(' '))+'</p>'+data.checks.map(x=>'<article>'+esc(x.key)+' · '+esc(x.state)+'</article>').join(''))
 }else if(id==='cloudrank'){
 const rows=[]
 let complete=false
 for(let i=0;i<100;i++){
 const page=await call('journal',{offset:100*i})
 rows.push(...page.rows.map(x=>x.payload).filter(r=>!r.side&&/^S([1-9]|1[0-7])$/.test(r.source)&&Number.isSafeInteger(r.start)&&(!r.end||Number.isSafeInteger(r.end))))
 if(page.rows.length<100){complete=true;break}
 }
 state='Redis connected'
 show('Cloud rankings','<p>'+rows.length+' automatic signal records. '+(complete?'':'Latest 10,000 journal events only.')+'</p>'+table(rows))
 }else{
 offset=id==='next'?offset+100:id==='prev'?Math.max(0,offset-100):0
 const data=await call('journal',{offset})
 state='Redis connected'
 show('Cloud journal',(data.rows.map(x=>entry(x.payload)).join('')||'<p>No saved events here yet.</p>')+(offset?btn('prev','Newer'):'')+(data.rows.length===100?btn('next','Older'):''))
 }
 }catch(e){show('Could not complete check','<p>'+esc(e.message)+'</p>')}
 finally{busy=false}
}
