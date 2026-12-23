import {clock,dateKey} from '../finance.mjs'
const times=[540,750,935]
export const briefKeys=times.map(m=>'{laxmi}:brief:'+m)
export async function brief(t,report,redis,env=process.env){
 const i=times.findIndex(m=>clock(t)>=m&&clock(t)<m+5)
 if(i<0)return
 const key=briefKeys[i],day=dateKey(t)
 const data=await report()
 if(!data.enabled||!await redis(['SET',key+':'+day,'1','NX','EX',86400]))return
 const {account,periods,ranking}=data.insights
 const s=periods.Today
 const text='Laxmi paper · '+day+' · '+['Morning','Midday','Close'][i]+
 ' · '+(data.paused?'Paused':data.last?.phase||'Awaiting first scan')+
 ' · Cash ₹'+account.cash+' · Planned risk ₹'+account.risk.planned+
 ' · Today '+s.count+' closed · Net ₹'+s.net+' · Costs ₹'+s.fees+
 ' · Open '+account.current.length+' · Unresolved '+account.missing+' · Data gaps '+s.gaps+
 ' · Consistent '+(ranking.filter(r=>r.consistent).map(r=>r.source).join(', ')||'none established')
 const token=env.TELEGRAM_BOT_TOKEN,chat_id=env.TELEGRAM_CHAT_ID
 let delivery='In app'
 if(token&&chat_id){
 try{
 const res=await fetch('https://api.telegram.org/bot'+token+'/sendMessage',{method:'POST',redirect:'error',signal:AbortSignal.timeout(4500),headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id,text})})
 if(!res.ok||!(await res.json()).ok)throw Error()
 delivery='Telegram sent'
 }catch{delivery='Telegram failed'}
 }
 await redis(['SET',key,JSON.stringify({text,delivery})])
}
