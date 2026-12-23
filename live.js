import {family,regime,optionQuality} from './finance.mjs'
import * as research from './research.js'
import {initial,enter,close,tick,round,log,day} from './engine.mjs'
import {opportunities,label,performanceRows} from './strategies.mjs'
import {ready,estimate} from './signals.mjs'
const $=s=>document.querySelector(s),main=$('main'),modal=$('dialog')
const key='laxmi.broker.paper.v1'
let s=JSON.parse(localStorage.getItem(key)||'null')||{...initial(),meta:{},seen:{},watch:[]}
const save=()=>{localStorage.setItem(key,JSON.stringify(s));research.sync(s)}
const money=x=>Number.isFinite(x)?'₹'+x.toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2}):'—'
const time=t=>new Date(t).toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit',second:'2-digit'})
const button=(act,label,c='soft')=>'<button class="'+c+'" data-live="'+act+'">'+label+'</button>'
const row=(a,b)=>'<div class="row"><div>'+a+'</div><div>'+b+'</div></div>'
const field=(n,label,v,step='.01')=>'<label>'+label+'<input name="'+n+'" type="number" step="'+step+'" min="'+step+'" required value="'+v+'"></label>'
const tabs=['Home','Discover','Portfolio','Alerts','Strategies','Settings'],filters=['Equity','Options','Saved']
let brokerStatus='',lastFailure=''
let page=tabs.includes(location.hash.slice(1))?location.hash.slice(1):'Home',filter='Equity',items=[],map={},plans={},warnings=[],open=false,stamp=0,received=0,issue='Connecting to INDmoney…',busy=false,active='',install,timeout
const now=()=>stamp+performance.now()-received
const fresh=()=>open&&!issue&&!document.hidden&&performance.now()-received<14000
const usable=a=>fresh()&&ready(a,now())&&(!a.expiry||a.expiry>day())
const name=id=>s.meta[id]?.name||map[id]?.name||id
const tracked=()=>[...new Set([...s.positions,...s.orders,...s.alerts].map(x=>x.id))]
function note(text){
 $('aside').textContent=text
 clearTimeout(timeout);timeout=setTimeout(()=>$('aside').textContent='',4500)
}
function change(a){
 if(!a.prev)return ''
 const p=(a.p/a.prev-1)*100
 return '<small class="'+(p<0?'red':'green')+'">'+(p>=0?'+':'')+p.toFixed(2)+'%</small>'
}
function chart(a){
 const v=a.bars.map(x=>x.c)
 if(v.length<2)return ''
 const lo=Math.min(...v),hi=Math.max(...v)
 const d=v.map((p,i)=>i*300/(v.length-1)+','+(66-60*(p-lo)/(hi-lo||1))).join(' ')
 return '<svg viewBox="0 0 300 72" width="100%" height="72" aria-label="Minute closes"><polyline points="'+d+'" stroke="#8951ff" fill="none" stroke-width="2"/></svg><small>'+time(a.bars[0].ts*1000)+' – '+time(a.bars.at(-1).ts*1000)+' IST · 1 min</small>'
}
function line(a){
 return '<button class="stock full" data-live="view:'+a.id+'"><div class="identity"><i style="--brand:#7134ed">'+a.name[0]+'</i><div>'+a.name+'<small>'+(a.expiry||a.code)+'</small></div></div><div class="end">'+money(a.p)+change(a)+'</div></button>'
}
function wallet(){
 return '<section class="wallet"><span>Paper cash · INDmoney prices</span><h1>'+money(s.cash)+'</h1>'+row(s.positions.length+' open · '+s.orders.length+' pending',button('Portfolio','Portfolio →','glass'))+'</section>'
}
function strategyPanel(){
 const rows=performanceRows(s,id=>usable(map[id])?map[id].bid:null)
 const total=rows.reduce((n,r)=>n+r.net,0)
 const pnl=x=>'<b class="'+(x>0?'green':x<0?'red':'')+'">'+money(x)+'</b>'
 return '<section class="stats">'+row('<h2>Strategy P&L</h2>',button('Home','View signals'))+
 '<p>Realised across all closed paper trades</p><h1>'+pnl(total)+'</h1>'+
 '<p>Each trade counts once under its chosen signal. Open P&L uses the current bid and estimated fees. A dash means the quote is unavailable.</p>'+
 rows.map(r=>'<article>'+row('<b>'+label(r.id)+'</b>','<small>'+r.count+' closed</small>')+
 '<div class="metrics">'+[['Profit',r.profit],['Loss',r.loss],['Net',r.net],['Open',r.open]].map(([k,v])=>'<div><small>'+k+'</small>'+pnl(v)+'</div>').join('')+'</div></article>').join('')+
 '<small>Results reflect your paper fills on this device, including any edited levels. Untraded signals earn no P&L.</small></section>'
}
function signalList(){
 return Object.entries(plans).map(([id,p])=>'<article>'+line(map[id])+
 '<p>Ask '+money(map[id].ask)+' · Stop '+money(p.stop)+' · Target '+money(p.target)+'</p>'+
 '<small>'+new Set(p.matches.map(x=>family(x.source))).size+' signal families · '+p.regime+(map[id].kind==='Option'?(optionQuality(map[id]).ok?' · Option checks passed':' · Selective filter failed'):'')+'</small>'+p.matches.map(x=>button('signal:'+id+':'+x.source,'Signal from '+label(x.source),'soft full')).join('')+'</article>').join('')
}

function home(){
 const indices=items.filter(a=>a.kind==='Index')
 return '<div class="grid"><div><section><h2>Market today</h2>'+indices.map(line).join('')+(indices.length?chart(indices[0]):'<p>Waiting for index quotes.</p>')+'</section><section><h2>Paper signals</h2><p>17 experimental rules · INDmoney</p>'+button('Strategies','Strategy P&L')+''+
 (signalList()||'<p>'+(fresh()?'No eligible setup. Signals require complete data and risk checks.':'Scanning paused.')+'</p>')+'</section></div><div>'+wallet()+'<section>'+row('<h2>Watchlist</h2>',button('Discover','Browse'))+(s.watch.length?s.watch.map(id=>map[id]?line(map[id]):'<p>'+name(id)+' unavailable '+button('forget:'+id,'Remove')+'</p>').join(''):items.filter(a=>a.kind==='Equity').slice(0,4).map(line).join(''))+'</section>'+research.dayPanel()+'</div></div>'
}
function discover(){
 const rows=items.filter(a=>filter==='Saved'?s.watch.includes(a.id):a.kind===(filter==='Options'?'Option':'Equity'))
 return '<section><div class="chips">'+filters.map(x=>button(x,x,x===filter?'on':'')).join('')+'</div><p>'+(filter==='Options'?'NIFTY, BANK NIFTY and SENSEX calls and puts · next expiry after today.':'Select a price for details and alerts.')+'</p>'+(rows.map(line).join('')||'<p>No contracts or quotes available here.</p>')+'</section>'
}
function portfolio(){
 const pnl=s.fills.reduce((n,x)=>n+(x.profit||0),0)
 return '<div class="grid"><section><h2>Paper positions</h2>'+s.positions.map(x=>{
 const a=map[x.id]
 return '<article><b>'+name(x.id)+'</b><small>'+label(x.source)+'</small><p>'+x.q+' × '+money(x.price)+' · Stop '+money(x.stop)+' · Target '+money(x.target)+'</p>'+(usable(a)?row('At bid '+money(a.bid*x.q-x.cost)+' before exit fee',button('exit:'+x.id,'Close at '+money(a.bid))):'<p>Exit paused · no current executable quote.</p>')+'</article>'
 }).join('')+(!s.positions.length?'<p>No open trades</p>':'')+'<h3>Pending limits</h3>'+s.orders.map(x=>row(label(x.source)+' · '+name(x.id)+' × '+x.q+' at '+money(x.price),button('cancel:'+x.id,'Cancel'))).join('')+'<h3>History</h3>'+s.fills.map(f=>'<article>'+f.day+' · '+time(f.time)+'<br>'+label(f.source)+' · '+f.side+' '+name(f.id)+' × '+f.q+' at '+money(f.price)+(f.reason?' · '+f.reason+' '+money(f.profit):'')+'</article>').join('')+'</section><div>'+wallet()+'<section>Realised P&L<h2>'+money(pnl)+'</h2><p>Estimated fees included. Orders and stops run only while this tab is visible. Missed prices cannot be recovered.</p></section></div></div>'
}
function alerts(){
 return '<section><h2>Price alerts</h2><p>Keep this tab visible for alerts, fills and exits.</p>'+s.alerts.map((x,i)=>row(name(x.id)+(x.up?' ≥ ':' ≤ ')+money(x.price),button('remove:'+i,'Remove'))).join('')+'<h3>Activity</h3>'+s.events.map(e=>'<article>'+e.msg+'<small>'+new Date(e.time).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})+' IST</small></article>').join('')+'</section>'
}
function settings(){
 return '<section>'+row('<h2>Pratham</h2>',button('logout','Sign out'))+'<p>INDmoney · read only. Your paper account stays in this browser. Use one tab. Redis can store history and compare results across devices.</p><form id="limits">'+field('risk','Manual loss limit per trade (₹)',s.risk)+'<label><input name="lock" type="checkbox" '+(s.lock?'checked':'')+'> Pause browser entries</label><button class="primary">Save limits</button></form><hr>'+row('Appearance',button('theme','Switch theme'))+row('Android',button('install','Install app'))+'<hr>'+research.controls()+button('reset','Reset manual paper account','red')+'</section>'
}
function render(){
 $('nav').innerHTML=tabs.slice(0,5).map(t=>button(t,t,t===page?'active':'')).join('')
 $('#tools').innerHTML=button('Settings','Settings ⚙')
 main.innerHTML='<div class="row intro"><h1>'+(page==='Home'?'Hello, Pratham':page)+'</h1>'+button('refresh','↻ Refresh','feedbutton')+'</div><section class="feed" role="status"></section><div class="broker">'+({Home:home,Discover:discover,Portfolio:portfolio,Alerts:alerts,Strategies:()=>research.panel(strategyPanel()),Settings:settings}[page])()+'</div><footer>Paper trading only · No broker orders · Sampled prices may be delayed</footer>'
 status()
}
function status(){
 const text=issue||((open?(fresh()?'Regular hours · 5s refresh':'Paused · waiting for prices'):'Outside regular hours')+' · Fetched '+time(stamp)+' IST')
 $('.feed').textContent=[text,brokerStatus,...warnings].filter(Boolean).join(' · ')
 if($('#review'))$('#review').textContent=usable(map[active])?'Current ask '+money(map[active].ask)+' · '+time(stamp)+' IST':'Paper execution paused'
}
async function refresh(){
 if(busy||document.hidden)return
 busy=true
 try{
 const started=performance.now()
 const response=await fetch('/api/market',{method:'POST',headers:{'X-Laxmi':'1','Content-Type':'application/json'},body:JSON.stringify({tracked:[...new Set([...tracked().map(id=>s.meta[id]?.code).filter(Boolean),...research.extraCodes()])]}),signal:AbortSignal.timeout(20000)})
 if(response.status===401){location.reload();return}
 const data=await response.json()
 if(!response.ok)throw Error(data.error||'Provider unavailable')
 if(document.hidden)return
 brokerStatus=data.broker?.mode==='Automatic'?'Auto renewal · expires '+new Date(data.broker.expires).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})+' IST':data.broker?'Manual token':''
 lastFailure='';const poll=research.pollWorker(data.background)
 poll.then(()=>{if(['Home','Strategies'].includes(page)&&!modal.open)render()})
 research.setBaskets(data.baskets);stamp=data.now;received=started;open=data.open;warnings=data.warnings;issue=''
 items=data.items.map(a=>{
 const found=Object.entries(s.meta).find(([,x])=>x.code===a.code&&x.expiry>day())
 if(a.kind==='Tracked'&&found)a={...a,...found[1]}
 return {...a,id:a.code+(a.expiry?'_'+a.expiry:'')}
 }).filter(a=>a.kind!=='Tracked')
 map=Object.fromEntries(items.map(a=>[a.id,a]))
 const before=s.events[0]
 const eligible=items.filter(usable)
 if(open&&!eligible.length)warnings.push('Waiting for recent candles and two-sided quotes. Fills paused.')
 if(fresh())research.record(s,items,eligible,now())
 tick(s,Object.fromEntries(eligible.map(a=>[a.id,a])))
 plans={}
 for(const a of eligible){
 const matches=opportunities(a,items,s,now())
 if(!matches.length)continue
 plans[a.id]={...matches[0],matches,regime:regime(a,items)}
 for(const p of matches){
 const key=a.id+':'+p.source
 if(s.seen[key]!==p.ts){
 s.seen[key]=p.ts
 log(s,'Signal from '+label(p.source)+' · '+a.name+' at '+money(a.ask))
 }
 }
 }
 if(s.events[0]!==before)note(s.events[0].msg)
 save()
 }catch(e){
 brokerStatus=''
 issue=e.name==='Error'?e.message:'Connection unavailable. Refresh to retry.'
 if(issue!==lastFailure){note(issue);lastFailure=issue}
 items=[];map={};plans={};warnings=[]
 }finally{
 busy=false
 if(page==='Settings')status();else render()
 }
}
function remember(a){s.meta[a.id]={code:a.code,lot:a.lot,kind:a.kind,name:a.name,expiry:a.expiry}}
function view(a,source){
 if(!a)return
 if(source&&(!fresh()||!plans[a.id]?.matches.some(x=>x.source===source)))return note('Signal expired')
 active=a.id
 const p=fresh()?plans[a.id]?.matches.find(x=>!source||x.source===source):null,option=a.kind==='Option',gap=a.ask*(option?.16:.017)
 modal.innerHTML=row('<h2>'+a.name+'</h2>',button('dismiss','×'))+
 '<p>'+a.code+' · Snapshot '+time(stamp)+' IST</p><h1>'+money(a.p)+'</h1>'+chart(a)+
 (option?'<p>High risk · Expiry '+a.expiry+' · Lot '+a.lot+'<br>OI '+(a.oi??'—')+' · IV '+(a.iv??'—')+' · Delta '+(a.delta??'—')+'</p>':'')+
 '<p>Bid '+money(a.bid)+' · Ask '+money(a.ask)+'</p>'+button('star',s.watch.includes(a.id)?'Remove from watchlist':'Save to watchlist')+
 (a.kind==='Index'?'':usable(a)?'<p>'+(p?'<b>Signal from '+label(p.source)+'</b><br>'+p.reason+' Experimental paper setup.':'Manual practice · Editable example levels only.')+'</p><form id="buy" data-source="'+(p?.source||'Manual')+'" data-price="'+a.ask+'" data-ts="'+(p?.ts||0)+'"><div class="pair">'+field('units',option?'Lots':'Shares',p?p.q/a.lot:1,1)+'<label>Order<select name="type"><option>Market</option><option>Limit</option></select></label></div><div hidden id="limit">'+field('limit','Limit price',a.ask)+'</div><div class="pair">'+field('stop','Stop',p?.stop??round(a.ask-gap))+field('target','Target',p?.target??round(a.ask+gap*2.5))+'</div><p id="cost"></p><small>Estimated intraday brokerage, taxes and exchange charges included. Gaps can exceed planned loss. Monitoring stops when hidden.</small><button class="primary full">Confirm paper buy</button></form>':'<p>Trading paused. Requires regular hours, current candles, a narrow spread and a valid contract.</p>')+
 '<p id="review"></p><form id="alarm">'+field('price','Alert at ₹',round(a.p*1.01))+'<button class="soft full">Set price alert</button></form><p id="error" class="red" role="alert"></p>'
 if(!modal.open)modal.showModal()
 status()
 const f=$('#buy')
 if(f){
 f.oninput=()=>{
 const d=Object.fromEntries(new FormData(f)),limit=d.type==='Limit'
 $('#limit').hidden=!limit
 const e=estimate(limit?+d.limit:a.ask,+d.stop,+d.units*a.lot,a)
 $('#cost').textContent='Cost '+money(e.cost)+' · Planned loss '+money(e.risk)
 };f.oninput()
 }
}
function done(msg){modal.close();save();plans={};render();if(msg)note(msg)}
document.addEventListener('submit',e=>{
 e.preventDefault()
 const f=e.target,d=Object.fromEntries(new FormData(f)),a=map[active]
 try{
 if(f.id==='limits'){s.risk=+d.risk;s.lock=!!d.lock;done('Limits saved');return}
 if(!a)throw Error('Refresh and reopen the instrument.')
 remember(a)
 if(f.id==='alarm'){
 if(s.alerts.length>=8||+d.price===a.p)throw Error('Choose a different price. Maximum eight alerts.')
 s.alerts.push({id:a.id,price:+d.price,up:+d.price>a.p})
 done('Alert saved');return
 }
 if(!usable(a)||a.ask!==+f.dataset.price||(+f.dataset.ts&&!plans[a.id]?.matches.some(x=>x.ts===+f.dataset.ts&&x.source===f.dataset.source)))throw Error('Quote or setup changed. Reopen to review.')
 enter(s,a,+d.units*a.lot,+d.stop,+d.target,d.type==='Limit'?+d.limit:0,f.dataset.source)
 done(s.events[0].msg)
 }catch(err){$('#error').textContent=err.message}
})
document.addEventListener('click',async e=>{
 const lab=e.target.closest('[data-lab]')?.dataset?.lab
 if(lab)return research.action(lab,modal,render)
 const b=e.target.closest('[data-live]')
 if(!b)return
 const [k,id,source]=b.dataset.live.split(':')
 if(tabs.includes(k)){page=k;location.hash=k;render();scrollTo(0,0);return}
 if(filters.includes(k)){filter=k;render();return}
 switch(k){
 case 'signal':return view(map[id],source)
 case 'view':return view(map[id])
 case 'dismiss':return modal.close()
 case 'refresh':return refresh()
 case 'star':if(!map[active])return;remember(map[active]);s.watch=s.watch.includes(active)?s.watch.filter(x=>x!==active):[...s.watch,active];break
 case 'forget':s.watch=s.watch.filter(x=>x!==id);break
 case 'remove':s.alerts.splice(+id,1);break
 case 'cancel':s.orders=s.orders.filter(x=>x.id!==id);break
 case 'exit':if(!usable(map[id]))return note('Fresh quote needed');close(s,map[id]);break
 case 'theme':localStorage.dark=document.body.classList.toggle('dark')?'1':'0';return

 case 'install':if(install){await install.prompt();install=null}else note('Android Chrome → ⋮ → Add to Home screen');return
 case 'logout':try{if((await fetch('/api/auth',{method:'POST',headers:{'Content-Type':'application/json','X-Laxmi':'1'},body:'{"logout":true}'})).ok)return location.replace('/')}catch{}return note('Could not sign out. Retry.')
 case 'reset':if(!confirm('Clear local manual trades? Auto and cloud history will stay.'))return;s={...initial(),meta:{},seen:{},watch:[]};break
 }
 done()
})
window.onhashchange=()=>{page=tabs.includes(location.hash.slice(1))?location.hash.slice(1):'Home';render()}
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();install=e})
document.addEventListener('visibilitychange',()=>{issue='Paused · refreshing prices';plans={};status();if(!document.hidden)refresh()})
document.body.classList.toggle('dark',localStorage.dark==='1')
render();refresh()
setInterval(()=>{if(!stamp||open||performance.now()-received>=60000)refresh();if(!fresh()&&Object.keys(plans).length){plans={};if(page==='Home')render()}status()},5000)
if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js')

