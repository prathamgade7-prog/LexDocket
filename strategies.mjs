import {planFor} from './finance.mjs'
import {round,guard,fee} from './engine.mjs'
import {ready} from './signals.mjs'

export const names=[
 'Opening range breakout','VWAP breakout','EMA crossover','Supertrend','Volume breakout',
 'Previous day high / low','RSI reversal','Moving average pullback','Support / resistance reversal',
 'Open interest buildup','Put-call ratio','OI change + price action','Delta strike selection',
 '52-week high breakout','20/50 EMA crossover','Relative strength momentum','Multi-timeframe confirmation'
]
export const label=id=>names[Number(id?.slice(1))-1]?id+' · '+names[Number(id.slice(1))-1]:'Manual / earlier'
const sum=xs=>xs.reduce((a,b)=>a+b,0)
const avg=xs=>sum(xs)/xs.length
const ema=(xs,n)=>xs.reduce((a,x)=>a+(x-a)*2/(n+1))
const high=xs=>Math.max(...xs.map(x=>x.h))
const low=xs=>Math.min(...xs.map(x=>x.l))
const crossed=(before,after,level)=>before<=level&&after>level
const crossEMA=(xs,n,m)=>xs.length>m&&ema(xs.slice(0,-1),n)<=ema(xs.slice(0,-1),m)&&ema(xs,n)>ema(xs,m)
const volumePrice=xs=>sum(xs.map(x=>x.v*(x.h+x.l+x.c)/3))/sum(xs.map(x=>x.v))
function rsi(xs){
 const changes=xs.slice(-15).slice(1).map((x,i)=>x-xs.at(i-15))
 const up=sum(changes.map(x=>Math.max(0,x))),total=sum(changes.map(Math.abs))
 return total?100*up/total:50
}
const tr=(x,prev)=>Math.max(x.h-x.l,Math.abs(x.h-prev.c),Math.abs(x.l-prev.c))
function superFlip(xs){
 let upper=Infinity,lower=-Infinity,bull=false,atr=0,flip=false
 for(let i=1;i<xs.length;i++){
 const x=xs[i],p=xs[i-1],mid=(x.h+x.l)/2
 atr=i<=10?atr+tr(x,p)/10:(9*atr+tr(x,p))/10
 if(i<10)continue
 upper=p.c>upper?mid+3*atr:Math.min(upper,mid+3*atr)
 lower=p.c<lower?mid-3*atr:Math.max(lower,mid-3*atr)
 flip=!bull&&x.c>upper
 bull=bull?x.c>=lower:flip
 }
 return flip
}
const date=ts=>new Date(ts*1000+19800000).toISOString().slice(0,10)
export function rules(a,universe){
 const xs=a.bars,b=xs.at(-1),p=xs.at(-2),hits=[]
 if(xs.length<16||xs.some((x,i)=>!(x.h>=x.c&&x.c>=x.l&&x.l>0)||i&&x.ts-xs[i-1].ts!==60))return hits
 const add=(n,ok,reason)=>{if(ok)hits.push({source:'S'+n,reason})}
 const prices=xs.map(x=>x.c),prev=xs.slice(0,-1),up=b.c>p.c,fromOpen=(xs[0].ts+19800)%86400===33300
 const recent=prev.slice(-20),level=low(recent),resistance=high(recent)
 const daily=a.daily||[],y=daily.at(-1)
 add(1,fromOpen&&crossed(p.c,b.c,high(xs.slice(0,15))),'Closed above the first 15 minutes’ high.')
 add(2,fromOpen&&xs.every(x=>x.v>=0)&&p.c<=volumePrice(prev)&&b.c>volumePrice(xs)&&up,'Price crossed above session VWAP.')
 add(3,crossEMA(prices,9,21),'9 EMA crossed above 21 EMA.')
 add(4,superFlip(xs),'10-period Supertrend flipped upward at 3× ATR.')
 if(xs.length>=22&&b.c>high(prev.slice(-21))&&b.v>=1.3*avg(prev.slice(-21).map(x=>x.v))&&b.v>0&&ema(prices,9)>ema(prices,21)&&b.c>volumePrice(xs.slice(-22)))add(5,true,'21-minute high cleared with volume and trend confirmation.')
 add(6,y&&(crossed(p.c,b.c,y.h)||crossed(p.c,b.c,y.l)),'Cleared the prior high or reclaimed the prior low.')
 add(7,rsi(prices.slice(0,-1))<=30&&rsi(prices)>30,'14-period RSI recovered above 30.')
 const fast=ema(prices,9)
 add(8,xs.length>=21&&fast>ema(prices,21)&&b.l<=fast&&b.c>fast&&up,'Price bounced at the rising trend’s fast average.')
 add(9,recent.length===20&&b.l<=level&&b.c>level&&up&&b.c<(level+resistance)/2,'Rejected a 20-bar support break and closed higher.')
 const idx=universe.find(x=>x.name===(a.benchmark||'NIFTY 50'))
 if(a.kind==='Option'&&a.side){
 const direction=a.side==='ce'?1:-1
 const aligned=idx?.prev>0&&(idx.p-idx.prev)*direction>0
 const liquid=a.volume>0&&a.oi>0&&up&&aligned
 add(10,liquid&&a.previousOI>0&&a.oi>=1.05*a.previousOI&&a.prev>0&&a.p>a.prev,'Premium rose and open interest increased at least 5% from the previous session.')
 add(11,liquid&&a.pcr>0&&(direction===1?a.pcr>1.2:a.pcr<.8),'Nearby matched-strike PCR '+Number(a.pcr).toFixed(2)+' and underlying direction agree.')
 add(12,liquid&&a.previousOI>a.oi&&b.c>resistance,'Option premium broke resistance while open interest fell.')
 const best=universe.filter(x=>x.benchmark===a.benchmark&&x.side===a.side&&x.expiry===a.expiry&&Number.isFinite(x.delta)&&direction*x.delta>=.35&&direction*x.delta<=.65&&x.ask>=x.bid&&x.bid>0&&x.ask/x.bid<=1.02&&x.volume>0).sort((x,y)=>Math.abs(direction*x.delta-.5)-Math.abs(direction*y.delta-.5))[0]
 add(13,liquid&&best===a&&b.c>ema(prices,9),'Nearest eligible absolute delta to 0.50 with premium momentum.')
 }
 if(a.kind==='Equity'&&daily.length){
 const year=daily.filter(x=>x.ts>=b.ts-364*86400)
 const closes=daily.map(x=>x.c)
 add(14,year.length>=220&&daily[0].ts<=b.ts-364*86400&&crossed(p.c,b.c,high(year)),'Cleared the previous 52-week high.')
 add(15,crossEMA(closes,20,50)&&up&&b.c>y.c,'20-day EMA crossed 50-day EMA on the latest completed day. Intraday price confirms.')
 const benchmark=new Map((idx?.daily||[]).map(x=>[date(x.ts),x.c]))
 const pair=daily.filter(x=>benchmark.has(date(x.ts))).slice(-21)
 if(pair.length===21&&pair.at(-1)===y){
 const relative=y.c/pair[0].c-benchmark.get(date(y.ts))/benchmark.get(date(pair[0].ts))
 add(16,relative>.02&&b.c>y.c&&b.c>resistance,'Outperformed NIFTY by over two percentage points in 20 sessions and broke resistance.')
 }
 }
 const five=xs.filter(x=>(x.ts+60)%300===0).map(x=>x.c)
 add(17,five.length>=10&&ema(five,4)>ema(five,9)&&ema(prices,9)>ema(prices,21)&&crossed(p.c,b.c,high(prev.slice(-5))),'One- and five-minute trends agree with a five-bar breakout.')
 return hits
}
export function opportunities(a,items,s,now){
 if(a.kind==='Tracked'||!ready(a,now)||a.expiry&&a.expiry<=date(now/1000))return []
 const hits=rules(a,items)
 if(!hits.length)return []
 const b=a.bars.at(-1),xs=a.bars.slice(-15)
 const gap=Math.max(1.5*avg(xs.slice(1).map((x,i)=>tr(x,xs[i]))),a.ask*.006,3*(a.ask-a.bid))
 if(Math.abs(a.ask-b.c)>gap*.5)return []
 const {stop,target,q}=planFor(a,gap)
 if(s)try{guard(s,a,q,a.ask,stop,target)}catch{return []}
 return hits.map(h=>({...h,stop,target,q,ts:b.ts}))
}
export function performanceRows(s,quote){
 const rows=[...names.map((name,i)=>'S'+(i+1)),'Manual'].map(id=>({id,count:0,profit:0,loss:0,open:0,net:0}))
 const row=x=>rows.find(r=>r.id===x.source)||rows.at(-1)
 for(const x of s.fills.filter(x=>x.side==='Sell')){
 const r=row(x);r.count++;r.profit=round(r.profit+Math.max(0,x.profit));r.loss=round(r.loss+Math.min(0,x.profit));r.net=round(r.profit+r.loss)
 }
 for(const x of s.positions){
 const r=row(x),bid=quote(x.id)
 r.open=bid>0&&r.open!==null?round(r.open+x.q*bid-fee(bid,x.q,x.id,true)-x.cost):null
 }
 return rows
}
