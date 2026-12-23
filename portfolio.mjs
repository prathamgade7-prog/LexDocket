import {charges,credit,costOf,sizing,cents,protection,dateKey,clock,groupKey,family,optionQuality,regime,version,stats} from './finance.mjs'
import {opportunities,names} from './strategies.mjs'
export function simulate(records,a,p,time,price=a.ask,lock=false,carry={},past=[]){
 const source=p.source,id=[source,a.id,p.ts].join(':')
 if(records.some(r=>r.id===id))return
 const selective=source==='Selective',shared=selective||source==='Master'
 const same=records.filter(r=>r.source===source&&r.funded)
 const open=same.filter(r=>!r.end)
 const balance=100000+(carry[source]||0)+same.reduce((v,r)=>v+(r.pnl||0),0)
 const cash=balance-[...past.filter(r=>r.source===source),...same].filter(r=>r.end&&!Number.isFinite(r.pnl)).reduce((n,r)=>n+Math.max(0,r.reserve??r.cost??20000),0)-open.reduce((n,r)=>n+r.cost,0)
 const guard=protection([...past.filter(x=>x.source===source),...same],time)
 const group=groupKey(a),bucket=a.kind==='Option'?'Options':['S14','S15','S16','S17'].includes(p.lead)?'Swing':family(p.lead)
 const ceiling=({Options:10000,Trend:20000,Breakout:15000,Reversal:10000,Swing:15000})[bucket]||10000
 const room=selective?ceiling-open.filter(r=>r.bucket===bucket).reduce((n,r)=>n+r.cost,0):20000
 const cap=Math.min(room,cash-(selective?30000:0))
 const lot=a.lot||1,budget=Math.min(guard.left,500,balance*.005)*(selective?(p.regime==='Volatile'?.5:p.strong?1:.75):1)
 const wanted=shared?sizing({...a,ask:price},p.stop,cap,budget):p.q
 const available=Number.isFinite(a.askQty)?Math.floor(a.askQty/lot)*lot:wanted
 const units=Math.min(wanted,available),q=units>0?units:lot
 const cost=costOf(price,q,a),risk=cents(cost-credit(p.stop,q,a))
 const reason=lock?'Paused':p.block||guard.reason||(price<=p.stop||price>=p.target||p.stop<=0?'Gap':
 available<lot&&wanted?'No displayed lot':!wanted||risk>budget+.001||cost>cap?'Risk or cash limit':
 credit(p.target,q,a)-cost<1.5*risk?'Reward limit':
 open.some(r=>r.asset===a.id)?'Duplicate position':shared&&open.some(r=>r.group===group)?'Correlated position':
 open.length>=3?'Position cap':!shared&&same.filter(r=>dateKey(r.start)===dateKey(time)).length>=5?'Daily cap':'')
 const buy=charges(price,q,a)
 const r={id,version,asset:a.id,source,name:a.name,start:time,entry:price,q,initialQ:q,lot,target:p.target,stop:p.stop,initialStop:p.stop,cost,risk,charges:buy,fees:buy.total,brokerage:buy.brokerage,group,bucket,regime:p.regime||'Unknown',sources:p.sources,confirmations:p.confirmations,partialFill:q<wanted,depthUnknown:!Number.isFinite(a.askQty),funded:!reason,reason,mark:a.bid,markTime:time}
 records.push(r)
 return r
}
function reduce(r,bid,q){
 const fee=charges(bid,q,r.asset,true)
 if(r.charges)for(const k of Object.keys(fee))r.charges[k]=cents(r.charges[k]+fee[k])
 r.gross=cents((r.gross||0)+(bid-r.entry)*q)
 r.fees=cents((r.fees||0)+fee.total);r.brokerage=cents((r.brokerage||0)+fee.brokerage)
 r.cost=cents(r.cost-credit(bid,q,r.asset));r.q-=q
}
export function settle(r,t,bid,outcome){
 if(r.end)return
 r.end=t;r.outcome=outcome
 if(bid>0){
 r.exit=bid
 if(!r.version){r.pnl=cents(bid*r.q-Math.max(1,bid*r.q*.0005)-r.cost);return}
 const q=r.q,cost=r.cost
 reduce(r,bid,q);r.pnl=cents(-r.cost);r.cost=cost;r.q=q
 }
}
export function update(records,quotes,t){
 for(const r of records){
 if(r.end)continue
 if(dateKey(r.start)!==dateKey(t)){settle(r,t,null,'Unobserved close');continue}
 const a=quotes[r.asset],bid=a?.bid
 if(!a)continue
 const start=Math.ceil((r.checked||r.start)/60000)*60
 const bars=(a.bars||[]).filter(b=>b.ts>=start&&b.ts*1000+60000<=t)
 if(start*1000+60000<=t&&bars[0]?.ts!==start)r.gap=true
 let next=start
 for(const b of bars){
 if(b.ts!==next||!(b.o>0&&b.l>0&&b.h>=b.o&&b.l<=b.o)){r.gap=true;break}
 next+=60;r.checked=next*1000
 const stop=b.l<=r.stop,hit=b.h>=r.target
 if((stop||hit)&&!r.pending){
 r.ambiguous=stop&&hit;r.recovered=true
 settle(r,r.checked,cents((stop?Math.min(b.o,r.stop):r.target)*.9995),stop?'Stop':'Target');break
 }}
 if(r.end)continue
 if(next*1000+60000<=t){r.gap=true;r.checked=Math.floor(t/60000)*60000}
 if(!(bid>0))continue
 r.mark=bid;r.markTime=t
 const adaptive=r.source==='Selective'
 const closes=r.closes=[...(r.closes||[]),...bars.map(b=>b.c)].slice(-3)
 const outcome=bid<=r.stop?'Stop':bid>=r.target?'Target':clock(t)>=925?'Session exit':
 adaptive&&t-r.start>=45*60000?'Time exit':adaptive&&closes.length===3&&closes[2]<closes[1]&&closes[1]<closes[0]&&bid<r.entry?'Momentum reversal':''
 const depth=Number.isFinite(a.bidQty)?Math.max(0,Math.floor(a.bidQty/r.lot)*r.lot):r.q
 if(outcome||r.pending){
 if(depth>=r.q)settle(r,t,bid,r.pending||outcome)
 else{r.pending=outcome||r.pending;r.gap=true;if(depth>0)reduce(r,bid,depth)}
 continue
 }
 if(adaptive&&bid>=2*r.entry-r.initialStop){
 if(!r.scaled){
 const q=Math.min(depth,Math.floor(r.q/(2*r.lot))*r.lot)
 if(q>0){reduce(r,bid,q);r.partialPrice=bid;r.scaled=true}
 }
 r.stop=cents(Math.max(r.stop,Math.min(bid-.01,Math.max((r.cost+charges(bid,r.q,r.asset,true).total)/r.q,bid-(r.entry-r.initialStop)))))
 r.checked=Math.ceil(t/60000)*60000
 }
 }
}
export function rank(records){
 return names.map((_,i)=>{
 const source='S'+(i+1),all=records.filter(r=>r.source===source),s=stats(all)
 return {source,...s,signals:all.length,losses:all.filter(r=>r.funded&&r.pnl<0).length,open:all.filter(r=>r.funded&&!r.end).length}
 }).sort((a,b)=>Number(b.qualified)-Number(a.qualified)||b.score-a.score)
}
export function allocate(records,candidates,t,lock=false,carry={},past=[],approved=[]){
 if(!candidates.length)return
 const ranking=rank([...past,...records].filter(r=>r.version===version&&r.funded&&dateKey(r.start)>=dateKey(t-89*86400000)))
 for(const c of candidates){
 const {a,plans,market,price}=c
 const ids=plans.map(p=>p.source)
 const leaders=ranking.filter(r=>ids.includes(r.source)&&!r.suspended)
 const confirmations=new Set(leaders.map(r=>family(r.source))).size
 const quality=optionQuality(a)
 const conflict=market==='Bearish'&&a.side!=='pe'||market==='Bullish'&&a.side==='pe'
 const lead=leaders[0]
 c.common={...plans[0],sources:ids,regime:market,lead:lead?.source,confirmations,strong:lead?.consistent}
 c.priority=confirmations*100+(lead?.score||0)+quality.score
 c.block=!lead?'Suspended':!quality.ok?'Option quality':conflict?'Against market':market==='Unknown'?'Missing benchmark':confirmations<2?'Single family':''
 for(const p of plans){
 const base={...p,regime:market,lead:p.source,confirmations}
 simulate(records,a,base,t,price,lock,carry,past)
 if(approved.includes(p.source)){
 const trial=simulate(records,a,{...base,source:'Trial-'+p.source,target:cents(p.stop+1.1*(p.target-p.stop))},t,price,lock,carry,past)
 if(trial)trial.version='2.1'
 }
 }
 }
 for(const source of ['Master','Selective']){
 const list=source==='Master'?candidates:[...candidates].sort((a,b)=>b.priority-a.priority)
 for(const c of list)simulate(records,c.a,{...c.common,source,block:source==='Selective'?c.block:''},t,c.price,lock,carry,past)
 }
}
export function forward(records,items,eligible,t,lock,carry={},past=[],onlyOptions=false,multiple=1,approved=[]){
 update(records,Object.fromEntries(items.filter(a=>eligible.includes(a)||a.bars?.length&&t-a.bars.at(-1).ts*1000<=145000&&a.ask>=a.bid&&a.bid>0).map(a=>[a.id,a])),t)
 if(clock(t)>=925)return
 const candidates=[]
 for(const a of eligible){
 const plans=opportunities(a,items,null,t).filter(p=>!onlyOptions||['S10','S11','S12','S13'].includes(p.source)).map(p=>({...p,target:cents(p.stop+(p.target-p.stop)*multiple)}))
 if(plans.length)candidates.push({a,plans,market:regime(a,items),price:a.ask})
 }
 allocate(records,candidates,t,lock,carry,past,approved)
}
