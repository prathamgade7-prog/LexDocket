import {charges} from './finance.mjs'
export const initial=(cash=100000)=>({cash,start:cash,positions:[],orders:[],fills:[],alerts:[],events:[],watch:[3,4,5,6],risk:500,lock:false,step:0})
export const round=n=>Math.round(n*100)/100
export const fee=(p,q,a,sell=false)=>charges(p,q,a,sell).total
export function log(s,msg){
 s.events.unshift({msg,time:Date.now()})
 s.events.length=Math.min(100,s.events.length)
}
export function guard(s,a,q,p,stop,target){
 if(s.lock)throw Error('New trades are paused in settings.')
 if(!Number.isSafeInteger(q)||q<=0||q%a.lot||![p,stop,target].every(n=>Number.isFinite(n)&&n>0)||stop>=p||target<=p)throw Error('Check quantity, stop and target.')
 if(s.fills.filter(f=>f.side==='Buy'&&f.day===day()).length>=5)throw Error('Five entries today. Try again tomorrow.')
 if(s.positions.length+s.orders.length>=3)throw Error('Three open trades or orders allowed.')
 if([...s.positions,...s.orders].some(x=>x.id===a.id))throw Error('This instrument already has a trade or order.')
 const cost=round(q*p+fee(p,q,a))
 if(cost>s.cash||cost>s.start*.2)throw Error('Exceeds cash or the 20% position cap.')
 const loss=round(cost-stop*q+fee(stop,q,a,true))
 if(loss>s.risk)throw Error('Planned loss exceeds your risk limit.')
 if((target*q-fee(target,q,a,true)-cost)/loss<1.5)throw Error('Reward needs to be at least 1.5 times planned risk after fees.')
 return cost
}
export const day=()=>new Date(Date.now()+19800000).toISOString().slice(0,10)
export function enter(s,a,q,stop,target,limit=0,source='Manual'){
 if(!Number.isFinite(limit)||limit<0)throw Error('Invalid limit')
 const price=limit?Math.min(limit,a.ask):a.ask
 const cost=guard(s,a,q,price,stop,target)
 const order={source,id:a.id,q,stop,target,price,cost}
 if(limit&&limit<a.ask){s.orders.push(order);log(s,source+" · "+a.name+' • Limit order pending');return}
 s.cash=round(s.cash-cost)
 s.positions.push(order)
 s.fills.unshift({...order,side:'Buy',time:Date.now(),day:day()})
 log(s,source+" · "+a.name+' • Bought '+q+' at ₹'+price)
}
export function close(s,a,reason='Manual exit'){
 const x=s.positions.find(x=>x.id===a.id)
 if(!x)throw Error('Position already closed')
 const credit=round(a.bid*x.q-fee(a.bid,x.q,a,true))
 s.cash=round(s.cash+credit)
 s.positions=s.positions.filter(p=>p!==x)
 s.fills.unshift({...x,side:'Sell',price:a.bid,time:Date.now(),day:day(),profit:round(credit-x.cost),reason})
 log(s,(x.source||"Manual")+" · "+a.name+' • '+reason+' at ₹'+a.bid)
}
export function tick(s,assets){
 for(const x of [...s.positions]){
 const a=assets[x.id]
 if(!a)continue
 if(a.bid<=x.stop||a.bid>=x.target)close(s,a,a.bid<=x.stop?'Stop triggered':'Target reached')
 }
 for(const o of [...s.orders]){
 const a=assets[o.id]
 if(!a||a.ask>o.price)continue
 s.orders=s.orders.filter(x=>x!==o)
 try{enter(s,a,o.q,o.stop,o.target,0,o.source)}catch(e){log(s,a.name+' • Order rejected. '+e.message)}
 }
 s.alerts=s.alerts.filter(x=>{
 const a=assets[x.id];if(!a)return true;const hit=x.up?a.p>=x.price:a.p<=x.price
 if(hit)log(s,a.name+' crossed ₹'+x.price)
 return !hit
 })
}
export function replay(prices){
 let entry=0,profit=0,trades=0,wins=0
 for(let i=10;i<prices.length;i++){
 const prev=prices.slice(i-10,i),p=prices[i]
 if(entry&&(p<Math.min(...prev)||i===prices.length-1)){
 const net=p-.05-fee(p,1,null,true)-entry
 profit+=net;trades++;if(net>0)wins++;entry=0
 }else if(!entry&&i<prices.length-1&&prices[i-1]>Math.max(...prices.slice(i-10,i-1)))entry=p+.05+fee(p,1)
 }
 return {profit:round(profit),trades,wins}
}
