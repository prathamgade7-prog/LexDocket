import {stats,grouped,week,dateKey,clock,audit,version,cents} from './finance.mjs'
import {rank} from './portfolio.mjs'
export function analyse(rows,t=Date.now(),carry={},archive={}){
 const data=rows.filter(x=>x.version===version)
 const today=dateKey(t),fy=(+today.slice(0,4)-(today.slice(5,7)<'04'?1:0))+'-04-01'
 const starts={Today:today,Week:week(t),Month:today.slice(0,7)+'-01',FY:fy,'90 days':dateKey(t-89*86400000)}
 const recent=data.filter(x=>dateKey(x.start)>=starts['90 days'])
 const strategies=recent.filter(r=>/^S\d+$/.test(r.source)&&r.funded)
 const master=data.filter(x=>x.source==='Master')
 const carried=stats(master.filter(x=>x.archived)).net
 const account=audit(master,{Master:(carry.Master||0)-carried},t)
 const periods={}
 for(const [key,start] of Object.entries(starts)){
 const sample=data.filter(x=>dateKey(x.start)>=start)
 const selected=sample.filter(x=>x.source==='Master'&&x.funded)
 const skipped={}
 for(const r of sample)if(r.source==='Master'&&!r.funded)skipped[r.reason]=(skipped[r.reason]||0)+1
 for(const [day,counts] of Object.entries(archive))if(day>=start)for(const [reason,n] of Object.entries(counts))skipped[reason]=(skipped[reason]||0)+n
 const allocations=Object.entries({Trend:20000,Breakout:15000,Options:10000,Reversal:10000,Swing:15000}).map(([name,cap])=>({name,cap,cost:cents(data.filter(r=>r.source==='Selective'&&r.funded&&!r.end&&r.bucket===name).reduce((n,r)=>n+Math.max(0,r.cost),0))}))
 periods[key]={allocations,...stats(selected),selective:stats(sample.filter(x=>x.source==='Selective')),skipped,
 recovered:selected.filter(x=>x.recovered).length,ambiguous:selected.filter(x=>x.ambiguous).length,partial:selected.filter(x=>x.partialFill||x.scaled).length,
 daily:grouped(selected,x=>dateKey(x.start)).sort((a,b)=>b.name.localeCompare(a.name))}
 }
 const trials=rows.filter(r=>r.version==='2.1'&&dateKey(r.start)>=starts['90 days'])
 const experiments=[...new Set(trials.map(r=>r.source))].map(id=>{
 const source=id.slice(6),sample=trials.filter(r=>r.source===id),from=Math.min(...sample.map(r=>r.start))
 return {source,from:dateKey(from),base:stats(strategies.filter(r=>r.source===source&&r.start>=from)),trial:stats(sample)}
 })
 const details=rank(recent).filter(x=>x.count).map(x=>{const rs=strategies.filter(r=>r.source===x.source);return {...x,markets:grouped(rs,r=>r.regime),times:grouped(rs,r=>Math.floor(clock(r.start)/60)+' h')}})
 return {details,experiments,account,periods,legacy:rows.filter(x=>!x.version).length,ranking:rank(recent),conditions:grouped(strategies,x=>x.regime),hours:grouped(strategies,x=>Math.floor(clock(x.start)/60)+' h'),since:data.length?dateKey(data.reduce((n,r)=>Math.min(n,r.start),t)):null}
}
export function comparison(base,trial){
 const days=[...new Set(base.concat(trial).map(x=>dateKey(x.start)))].sort()
 if(days.length<2)return []
 const split=days[Math.max(1,Math.floor(days.length*.7))]
 const test=r=>dateKey(r.start)>=split
 return ['Master','Selective',...rank(base).map(r=>r.source)].map(source=>{
 const scores=rows=>{const rs=rows.filter(r=>r.source===source);return {train:stats(rs.filter(r=>!test(r))),test:stats(rs.filter(test))}}
 return {source,split,base:scores(base),trial:scores(trial)}
 }).filter(r=>r.base.train.count+r.base.test.count+r.trial.test.count+r.trial.train.count)
}
const money=n=>Number.isFinite(n)?'₹'+n.toLocaleString('en-IN',{maximumFractionDigits:2}):'Unavailable'
const list=rows=>rows.map(x=>x.source).join(', ')||'None established'
const clean=x=>String(x??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
const line=(key,value)=>'<div class="row"><span>'+clean(key)+'</span><b>'+clean(value)+'</b></div>'
function breakdown(rows){
 return rows.filter(x=>x.count||x.missing).map(x=>line(x.name+' · '+x.count+' trades',money(x.net))+'<small>'+(!x.qualified?'Provisional':x.consistent?'Consistently positive':x.suspended?'Avoid in testing':x.net<0?'Negative':'Mixed')+' · '+money(x.expectancy)+' per trade · '+x.days+' days</small>').join('')||'<p>Waiting for closed trades.</p>'
}
export function dashboard(data,period,btn,reports=[]){
 if(!data)return '<p>Waiting for server results.</p>'
 const {account:a,periods,ranking,conditions,hours}=data,s=periods[period],r=a.risk
 return '<h2>Shared ₹1 lakh</h2><small>Paper only · v2.0 · Available records from '+(data.since||'first signal')+' · '+data.legacy+' older records excluded</small>'+
 '<article><h3>Capital at risk now</h3>'+line('Cash',money(a.cash))+line('Open positions',a.current.length+' / 3')+line('Reserved for unresolved exits',money(a.reserve))+line('Open cost less partial exits',money(a.deployed))+line('Net value at bid',money(a.missing?null:a.value))+line('Planned loss to stops',money(r.planned))+line('New risk available',money(r.reason?0:Math.max(0,r.left)))+line('Today / week net',money(r.day)+' / '+money(r.week))+
 '<p>'+clean(a.missing?'Unresolved trades. Cash and risk are incomplete.':r.reason||'Risk checks active')+' · Gaps may lose more than planned. Open cost is exposed if prices fall to zero. Daily loss limit ₹2,000 · Weekly ₹5,000 · Open risk ₹1,500.</p>'+
 a.current.map(x=>line(x.name+' × '+x.q,money(x.cost))+'<small>'+clean(x.sources?.join(', '))+' · Stop '+money(x.stop)+'</small>').join('')+'</article>'+
 '<div class="chips">'+Object.keys(periods).map(k=>btn('period-'+k,k===period?'✓ '+k:k)).join('')+'</div>'+
 '<article><h3>All eligible · '+period+'</h3>'+line('Gross',money(s.gross))+line('Brokerage',money(s.brokerage))+line('Other estimated charges',money(cents(s.fees-s.brokerage)))+'<details><summary>Cost breakdown</summary>'+Object.entries(s.charges).map(([k,v])=>line(k.toUpperCase(),money(v))).join('')+'</details>'+line('Closed net',money(s.net))+line('Realised drawdown',money(s.dd))+line('Closed / unresolved',s.count+' / '+s.missing)+
 '<p>One position per instrument, shared cash, group and risk limits. '+s.gaps+' trades with data gaps · '+s.recovered+' candle exits · '+s.ambiguous+' ambiguous · '+s.partial+' partial fills.</p><details><summary>Skipped opportunities</summary>'+ (Object.entries(s.skipped).map(([k,v])=>line(k,v)).join('')||'None')+'</details><details><summary>Daily net</summary>'+s.daily.map(x=>line(x.name,money(x.net))).join('')+'</details></article>'+
 '<article><h3>Selective · separate ₹1 lakh</h3>'+line('Closed net',money(s.selective.net))+line('Trades / unresolved',s.selective.count+' / '+s.selective.missing)+line('Drawdown',money(s.selective.dd))+s.allocations.map(x=>line(x.name,money(x.cost)+' / '+money(x.cap))).join('')+'<p>Two independent signal families, market and options filters, ₹30,000 reserve, category caps and adaptive exits. Changes are evaluated together.</p></article>'+
 data.experiments.map(x=>'<article><h3>'+clean(x.source)+' · Forward trial since '+x.from+'</h3>'+line('v2.0 · '+x.base.count+' closed',money(x.base.net))+line('v2.1 · '+x.trial.count+' closed',money(x.trial.net))+'</article>').join('')+
 '<h2>Strategy evidence · 90 days</h2><p>Independent accounts can overlap. Provisional until 30 closes across 10 days without unresolved closes or detected gaps.</p>'+
 line('Consistently positive',list(ranking.filter(x=>x.consistent)))+line('Net losers after charges',list(ranking.filter(x=>x.net<0)))+line('Brokerage alone erases gross gain',list(ranking.filter(x=>x.gross>0&&x.gross<x.brokerage)))+line('Gross positive, net negative',list(ranking.filter(x=>x.gross>0&&x.net<0)))+line('Suspended in Selective',list(ranking.filter(x=>x.suspended)))+
 '<details><summary>Break down individual strategies</summary>'+data.details.map(x=>'<details><summary>'+clean(x.source)+' · '+money(x.net)+'</summary>'+line('Gross',money(x.gross))+line('Brokerage',money(x.brokerage))+line('Total estimated charges',money(x.fees))+line('Net per closed trade',money(x.expectancy))+line('Last 30% of closes',money(x.recent))+'<h3>Market</h3>'+breakdown(x.markets)+'<h3>Entry hour · IST</h3>'+breakdown(x.times)+'</details>').join('')+'</details>'+
 '<p>Consistency requires positive net in both chronological samples and at least 60% positive days. Loss lists include provisional results.</p><article><h3>Market conditions</h3>'+breakdown(conditions)+'</article><article><h3>Entry hours · IST</h3>'+breakdown(hours)+'</article><h3>Briefings</h3>'+ (reports.map(x=>'<article>'+clean(x.text)+'<small>'+clean(x.delivery)+'</small></article>').join('')||'<p>Background schedule required · 09:00, 12:30 and 15:35 IST.</p>')
}
export function experiment(base,trial){
 const rows=comparison(base,trial)
 return '<article><h3>Target experiment · historical only</h3><p>v2.0 vs v2.1 trial (+10% stop-to-target distance). Split by trading date. To approve separate forward testing, set PAPER_TRIAL_STRATEGIES in Vercel to the selected IDs, e.g. S1,S5, then redeploy.</p>'+(rows.length?'<small>Held out from '+rows[0].split+' IST</small>'+rows.map(x=>line(x.source+' · training',money(x.base.train.net)+' / '+money(x.trial.train.net))+line('Held out ('+x.base.test.count+' / '+x.trial.test.count+')',money(x.base.test.net)+' / '+money(x.trial.test.net))).join(''):'Need at least two signal days.')+'</article>'
}
