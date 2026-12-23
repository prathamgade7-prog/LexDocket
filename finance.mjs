export const cents=n=>Math.round(n*100)/100
export const dateKey=t=>new Date(t+19800000).toISOString().slice(0,10)
export const clock=t=>Math.floor((t+19800000)/60000)%1440
export const week=t=>{const d=new Date(t+19800000);d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);return d.toISOString().slice(0,10)}
export const version='2.0'
export function segment(a){
 const code=String(a?.code||a?.asset||a?.id||a)
 const option=a?.kind==='Option'||/^(NFO|BFO)_/.test(code)
 return (/^(BSE|BFO)_/.test(code)?'B':'N')+(option?'FO':'SE')
}
// Published standard intraday rates. Round each component to paise per model fill.
export function charges(p,q,a,sell=false){
 const type=segment(a),opt=type.endsWith('FO'),n=p*q
 const brokerage=cents(opt?20:Math.max(2,Math.min(20,n*.001)))
 const exchange=cents(n*({NFO:.0003553,BFO:.000325,NSE:.0000307,BSE:.0000375})[type])
 const stt=sell?cents(n*(opt?.0015:.00025)):0
 const sebi=cents(n*.000001),ipft=cents(n*.000000001),stamp=sell?0:cents(n*.00003)
 const gst=cents(.18*(brokerage+exchange+sebi+ipft))
 return {brokerage,exchange,stt,sebi,ipft,stamp,gst,total:cents(brokerage+exchange+stt+sebi+ipft+stamp+gst)}
}
export const costOf=(p,q,a)=>cents(p*q+charges(p,q,a).total)
export const credit=(p,q,a)=>cents(p*q-charges(p,q,a,true).total)
export function sizing(a,stop,cap,budget){
 const lot=a.lot||1
 if(!(stop>0&&a.ask>stop&&budget>0&&cap>0&&lot>0))return 0
 let lo=0,hi=Math.min(1e6,Math.floor(cap/(lot*a.ask)))
 while(lo<hi){
 const k=Math.ceil((lo+hi)/2),q=k*lot,c=costOf(a.ask,q,a)
 if(c<=cap&&c-credit(stop,q,a)<=budget)lo=k;else hi=k-1
 }
 return lo*lot
}
export function protection(rows,t,capital=100000){
 const closed=rows.filter(x=>x.funded&&Number.isFinite(x.pnl)&&x.end<=t&&week(x.end)===week(t)).sort((a,b)=>a.end-b.end)
 const daily=closed.filter(x=>dateKey(x.end)===dateKey(t))
 const current=rows.filter(x=>x.funded&&!x.end)
 const used=current.reduce((n,x)=>n+Math.max(0,x.cost-credit(x.stop,x.q,x.asset)),0)
 let d=0,peak=0
 for(const x of daily){d+=x.pnl;peak=Math.max(peak,d)}
 const w=closed.reduce((n,x)=>n+x.pnl,0)
 const left=Math.min(capital*.02+d,capital*.05+w,capital*.015)-used
 const cooldown=daily.length>=2&&daily.slice(-2).every(x=>x.pnl<0)&&t-daily.at(-1).end<1800000
 const reason=rows.some(x=>x.funded&&x.end&&!Number.isFinite(x.pnl)&&week(x.end)===week(t))?'Unresolved trade':
 d<=-capital*.02?'Daily loss lock':w<=-capital*.05?'Weekly loss lock':peak>=capital*.015&&d<=peak*.5?'Profit protection':cooldown?'Loss cooldown':left<=0?'Risk budget used':''
 return {reason,left:cents(left),day:cents(d),week:cents(w),planned:cents(used)}
}
export function regime(a,items){
 const idx=items.find(x=>x.name===(a.benchmark||'NIFTY 50'))
 const xs=(idx?.bars||[]).slice(-21)
 if(xs.length<16||xs.at(-1).ts!==a.bars.at(-1)?.ts||xs.some((x,i)=>!(x.c>0)||i&&x.ts-xs[i-1].ts!==60))return 'Unknown'
 const shift=xs.at(-1).c/xs[0].c-1
 const volatility=Math.max(...xs.map(x=>x.h))/Math.min(...xs.map(x=>x.l))-1
 if(volatility>.013)return 'Volatile'
 return Math.abs(shift)<.0015?'Sideways':shift>0?'Bullish':'Bearish'
}
export function family(id){
 return ['S1','S2','S5','S6','S14'].includes(id)?'Breakout':['S7','S8','S9'].includes(id)?'Reversal':['S10','S11','S12'].includes(id)?'Positioning':id==='S13'?'Delta':'Trend'
}
export function optionQuality(a){
 if(a.kind!=='Option')return {ok:true,score:0}
 const spread=(a.ask-a.bid)/a.ask
 const delta=Math.abs(a.delta)
 const days=(Date.parse(a.expiry+'T15:30:00+05:30')-a.bars.at(-1).ts*1000)/86400000
 const decay=Math.abs(a.theta)/a.ask
 const ok=spread<=.012&&a.oi>0&&a.volume>0&&delta>=.3&&delta<=.75&&days>=1&&Number.isFinite(a.iv)&&a.iv>0&&(!Number.isFinite(decay)||decay<.3)
 const score=ok?Math.log10(a.volume+1)+Math.log10(a.oi+1)-spread*200-Math.abs(delta-.5)*10-Math.min(2,(decay||0)*10)-Math.abs(a.iv)/100-Math.abs(a.gamma||0)-Math.abs(a.vega||0)/a.ask:0
 return {ok,score}
}
export function groupKey(a){
 if(a.kind==='Option'||a.benchmark)return 'Index options'
 if(['SBI','HDFC Bank','ICICIBANK','AXISBANK','KOTAKBANK'].includes(a.name))return 'Banks'
 if(['Infosys','WIPRO','TCS','HCLTECH'].includes(a.name))return 'IT'
 return a.code||a.id
}
export function stats(rows){
 const trades=rows.filter(r=>r.funded&&Number.isFinite(r.pnl)).sort((a,b)=>a.end-b.end)
 const missing=rows.filter(r=>r.funded&&r.end&&!Number.isFinite(r.pnl)).length
 let net=0,dd=0,peak=0,wins=0,profit=0,loss=0,gross=0,brokerage=0,fees=0
 const charges={}
 const days=new Map()
 for(const x of trades){
 net=cents(net+x.pnl);peak=Math.max(peak,net);dd=Math.max(dd,cents(peak-net));wins+=Number(x.pnl>0)
 for(const [k,v] of Object.entries(x.charges||{}))charges[k]=cents((charges[k]||0)+v)
 gross+=x.gross??x.pnl;fees+=x.fees||0;brokerage+=x.brokerage||0
 profit+=Math.max(0,x.pnl);loss+=Math.min(0,x.pnl)
 const d=dateKey(x.start);days.set(d,(days.get(d)||0)+x.pnl)
 }
 const count=trades.length,positive=[...days.values()].filter(n=>n>0).length
 const gaps=trades.filter(x=>x.gap).length;const qualified=count>=30&&days.size>=10&&!missing&&!gaps
 const expectancy=count?net/count:0,pf=loss?profit/-loss:null
 const split=Math.floor(count*.7),recent=trades.slice(split).reduce((n,x)=>n+x.pnl,0)
 const consistency=positive/(days.size||1)
 const consistent=qualified&&net>0&&recent>0&&net-recent>0&&consistency>=.6
 const suspended=qualified&&net<0&&recent<0&&consistency<.5
 const score=cents(100*(.25*Math.tanh(expectancy/100)-.2*Math.min(dd/3000,1)+.15*Math.tanh((pf??(profit?3:1))-1)+.15*consistency+.1*Math.tanh(net/(dd+100))+.1*Math.tanh(recent/500)-.05*fees/(profit-loss+fees||1)))
 return {charges,gaps,net,dd,count,wins,positive,days:days.size,qualified,score,missing,consistent,suspended,expectancy:cents(expectancy),pf:pf===null?null:cents(pf),recent:cents(recent),profit:cents(profit),loss:cents(loss),gross:cents(gross),fees:cents(fees),brokerage:cents(brokerage)}
}
export function grouped(rows,fn){
 const groups=new Map()
 for(const x of rows){const k=fn(x);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(x)}
 return [...groups].map(([name,rs])=>({name,...stats(rs)})).sort((a,b)=>b.net-a.net)
}
export function audit(rows,carry,t){
 const all=rows.filter(r=>r.source==='Master'&&r.funded)
 const current=all.filter(r=>!r.end)
 const net=stats(all).net
 const balance=cents(100000+(carry.Master||0)+net)
 const deployed=cents(current.reduce((n,x)=>n+x.cost,0))
 const reserve=cents(all.filter(x=>x.end&&!Number.isFinite(x.pnl)).reduce((n,r)=>n+Math.max(0,r.reserve??r.cost??20000),0))
 const cash=cents(balance-deployed-reserve)
 const fresh=current.every(x=>x.mark>0&&t-x.markTime<=150000)
 const value=fresh?cents(cash+current.reduce((n,x)=>n+credit(x.mark,x.q,x.asset),0)):null
 const risk=protection(all,t)
 return {reserve,balance,cash,deployed,value,current,risk,net,missing:all.filter(x=>x.end&&!Number.isFinite(x.pnl)).length,
 duplicate:new Set(current.map(x=>x.asset)).size!==current.length}
}

export function planFor(a,gap){
 const stop=cents(a.ask-gap),q=sizing(a,stop,20000,500)||a.lot
 const cost=costOf(a.ask,q,a),risk=cost-credit(stop,q,a)
 let target=cents(a.ask+gap*2)
 for(let i=0;i<3;i++)target=cents(target+(cost+2*risk-credit(target,q,a))/q)
 return {stop,target,q}
}
