import {allocate,update,settle,forward} from './portfolio.mjs'
import {opportunities} from './strategies.mjs'
import {dateKey,clock,cents,regime} from './finance.mjs'
export {dateKey as dayOf} from './finance.mjs'
export * from './portfolio.mjs'
function variant(plans,multiple){
 return plans.map(p=>({...p,target:cents(p.stop+(p.target-p.stop)*multiple)}))
}
export function replayHistory({stocks,indexDaily,indexBars=[]},multiple=1){
 const records=[],events=new Map(),state=new Map()
 for(const stock of stocks)for(const b of stock.bars){
 const m=clock(b.ts*1000)
 if(m<555||m>=930||!(b.o>0&&b.l>0&&b.h>=Math.max(b.c,b.o)&&b.l<=Math.min(b.c,b.o)))continue
 if(!events.has(b.ts))events.set(b.ts,[])
 events.get(b.ts).push([stock,b])
 }
 let date='',benchmark
 const index=new Map(indexBars.map(b=>[b.ts,b]))
 for(const ts of [...events.keys()].sort((a,b)=>a-b)){
 const time=ts*1000,d=dateKey(time),candidates=[],quotes={}
 if(date!==d){
 update(records,{},time);date=d;state.clear()
 benchmark={name:'NIFTY 50',bars:[],daily:indexDaily.filter(x=>dateKey(x.ts*1000)<d)}
 }
 if(index.has(ts-60))benchmark.bars.push(index.get(ts-60))
 for(const [stock,b] of events.get(ts)){
 if(!state.has(stock.code))state.set(stock.code,{...stock,id:stock.code,kind:'Equity',lot:1,bars:[],daily:stock.daily.filter(x=>dateKey(x.ts*1000)<d)})
 const a=state.get(stock.code)
 if(a.bars.length&&a.bars.at(-1).ts!==ts-60)a.bars=[]
 if(clock(time)<925){
 const plans=variant(opportunities(a,[a,benchmark],null,time),multiple)
 if(plans.length)candidates.push({a:{...a},market:regime(a,[benchmark]),plans,price:cents(b.o*1.0005)})
 }
 a.bars.push(b);a.p=b.c;a.ask=cents(b.c*1.0005);a.bid=cents(b.c*.9995)
 quotes[a.id]={bid:a.bid,bars:[b]}
 }
 allocate(records,candidates,time)
 update(records,quotes,time+60000)
 }
 for(const r of records)if(!r.end)settle(r,r.markTime||r.start,null,'Incomplete session')
 return records
}
export function capture(items,time){
 return {time,items:items.filter(x=>x.kind==='Option'||x.kind==='Index').map(x=>({...x,daily:[],bars:x.bars.slice(-22)}))}
}
export function replayChains(frames,multiple=1){
 const records=[]
 for(const {time,items} of [...frames].sort((a,b)=>a.time-b.time)){
 const eligible=items.filter(a=>a.kind==='Option'&&a.bid>0&&a.ask>=a.bid&&a.ask/a.bid<=1.02&&time-a.bars.at(-1)?.ts*1000<=145000)
 forward(records,items,eligible,time,false,{},[],true,multiple)
 }
 return records
}
