import {planFor} from './finance.mjs'
import {round,fee,guard} from './engine.mjs'
export function ready(a,now){
 const t=a?.bars.at(-1)?.ts*1000
 return !!(a&&a.kind!=='Index'&&now-t>=60000&&now-t<=145000&&a.bid>0&&a.ask>=a.bid&&a.ask/a.bid<=1.02&&a.lot>0&&a.p>0&&Math.abs(a.p/a.ask-1)<.04)
}
function ema(values,n){
 return values.reduce((last,x)=>last+(x-last)*2/(n+1))
}
export function scan(a,s,now){
 if(!ready(a,now)||a.bars.length<22)return
 const bars=a.bars.slice(-22),b=bars.at(-1),past=bars.slice(0,-1)
 if(bars.some((x,i)=>!(x.l>0&&x.h>=x.c&&x.l<=x.c&&x.v>=0)||i&&x.ts-bars[i-1].ts!==60))return
 const prices=bars.map(x=>x.c),sum=xs=>xs.reduce((n,x)=>n+x,0)
 const vol=sum(past.map(x=>x.v))/past.length
 if(!vol||b.v<1.3*vol||ema(prices,9)<=ema(prices,21))return
 const vwap=sum(bars.map(x=>x.v*(x.c+x.h+x.l)/3))/sum(bars.map(x=>x.v))
 const high=Math.max(...past.map(x=>x.h))
 if(b.c<=high||b.c<=vwap||a.bid<high)return
 const atr=sum(bars.slice(-14).map((x,i)=>Math.max(x.h-x.l,Math.abs(x.h-prices[i+7]),Math.abs(x.l-prices[i+7]))))/14
 const gap=Math.max(atr*1.5,a.ask*.006,3*(a.ask-a.bid))
 if(a.ask-b.c>gap*.5)return
 const {stop,target,q}=planFor(a,gap)
 try{guard(s,a,q,a.ask,stop,target)}catch{return}
 return {stop,target,q,ts:b.ts,reason:'21-minute high cleared on '+(b.v/vol).toFixed(1)+'× volume. Fast trend above slow trend and price above volume-weighted average.'}
}
export function estimate(p,stop,q,a){
 return {cost:round(p*q+fee(p,q,a)),risk:round((p-stop)*q+fee(p,q,a)+fee(stop,q,a,true))}
}
