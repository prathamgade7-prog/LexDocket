import test from 'node:test'
import assert from 'node:assert/strict'
import {allocate,simulate,settle,update} from '../portfolio.mjs'
import {charges,planFor,protection,sizing,stats,optionQuality,regime} from '../finance.mjs'
import {analyse,comparison,dashboard} from '../reports.mjs'
import {brief} from '../lib/briefings.js'
const t=Date.parse('2026-12-17T10:00:00+05:30')
const a={id:'NSE_3045',code:'NSE_3045',name:'SBI',ask:100,bid:99.95,lot:1,kind:'Equity'}
const plan={...planFor(a,2),ts:t/1000,source:'S1'}
const candidate=(asset=a,sources=['S1','S3'])=>({a:asset,market:'Bullish',price:100,plans:sources.map(source=>({...plan,source}))})
test('shared positions consolidate families and reject correlated exposure',()=>{
 const rows=[]
 const bank={...a,id:'NSE_1333',code:'NSE_1333',name:'HDFC Bank'}
 allocate(rows,[candidate(),candidate(bank)],t)
 const master=rows.filter(r=>r.source==='Master')
 assert.equal(master.length,2)
 assert.deepEqual(master[0].sources,['S1','S3'])
 assert.equal(master[1].reason,'Correlated position')
 const account=analyse(rows,t).account
 assert.equal(account.balance,100000)
 assert.ok(account.cash>=80000&&account.cash<100000&&account.risk.planned<=500)
 const filtered=rows.find(r=>r.source==='Selective')
 assert.ok(filtered.funded&&filtered.cost<=15000)
 const other=[]
 allocate(other,[candidate(a,['S1','S5'])],t)
 assert.equal(other.find(r=>r.source==='Selective').reason,'Single family')
})
test('adaptive partial exit and remaining bid reconcile through costs',()=>{
 const rows=[]
 allocate(rows,[candidate()],t)
 const r=rows.find(r=>r.source==='Selective')
 update(rows,{[a.id]:{bid:102.5}},t+1000)
 assert.ok(r.scaled&&r.stop>=100)
 const q=r.q
 update(rows,{[a.id]:{bid:99}},t+2000)
 assert.equal(r.outcome,'Stop')
 assert.equal(r.gross,(r.initialQ-q)*2.5-q)
 assert.equal(r.pnl,Math.round((r.gross-r.fees)*100)/100)
})
test('missing scan uses completed bars with stop first on ambiguity',()=>{
 const rows=[],r=simulate(rows,a,plan,t)
 update(rows,{[a.id]:{bid:100,bars:[{ts:t/1000,o:95,l:94,h:110,c:100}]}},t+60000)
 assert.ok(r.recovered&&r.ambiguous&&r.exit<95&&r.pnl<0)
})
test('cash limits, displayed depth and segment charges',()=>{
 assert.equal(charges(100,50,'NFO_1',true).stt,7.5)
 assert.equal(charges(100,50,'BFO_1').brokerage,20)
 assert.equal(sizing({...a,lot:50},98,5000,500),0)
 const rows=[],r=simulate(rows,{...a,askQty:15},plan,t)
 assert.ok(r.partialFill&&r.q===15)
 update(rows,{[a.id]:{bid:97,bidQty:5}},t+1000)
 assert.equal(r.q,10)
 update(rows,{[a.id]:{bid:99,bidQty:10}},t+2000)
 assert.equal(r.gross,-25)
})
test('daily and weekly limits, profit protection and cooldown',()=>{
 const row=(pnl,end=t-1000)=>({pnl,end,funded:true})
 assert.equal(protection([row(-2000)],t).reason,'Daily loss lock')
 assert.equal(protection([row(-5000,t-86400000)],t).reason,'Weekly loss lock')
 assert.equal(protection([row(2000),row(-1200)],t).reason,'Profit protection')
 assert.equal(protection([row(-10),row(-10)],t).reason,'Loss cooldown')
})
test('qualification, suspension, recovery and held-out data',()=>{
 const series=n=>Array.from({length:30},(_,i)=>({version:'2.0',source:'S1',funded:true,start:t-(30-i)*86400000,end:t-(30-i)*86400000+1000,pnl:n}))
 assert.equal(stats(series(-10)).suspended,true)
 assert.equal(stats(series(10)).consistent,true)
 assert.equal(stats(series(10).slice(1)).consistent,false)
 assert.equal(stats([...series(-10),...series(20)]).suspended,false)
 const rows=[]
 allocate(rows,[candidate()],t,false,{},series(-10))
 assert.equal(rows.find(r=>r.source==='Selective').reason,'Single family')
 assert.equal(comparison(series(-10),series(20))[0].trial.test.net,180)
})
test('reports reconcile archived capital once and exclude old fees',()=>{
 const rows=[],r=simulate(rows,a,{...plan,source:'Master'},t)
 settle(r,t+60000,105)
 r.archived=true
 const data=analyse([r,{...r,version:undefined}],t+86400000,{Master:r.pnl})
 assert.equal(data.account.cash,100000+r.pnl)
 assert.equal(data.periods.Week.net,r.pnl)
 assert.equal(data.periods.Today.net,0)
 assert.equal(data.legacy,1)
 assert.match(dashboard(data,'Week',()=>''),/Shared/)
})
test('regime and option quality require observed inputs',()=>{
 const bars=Array.from({length:21},(_,i)=>({ts:t/1000+i*60,c:100+i*.02,h:100.5,l:100}))
 assert.equal(regime({bars},[{name:'NIFTY 50',bars}]),'Bullish')
 const x={...a,kind:'Option',bars,delta:.5,expiry:'2026-12-22',oi:200,volume:20,iv:15}
 assert.equal(optionQuality(x).ok,true)
 assert.equal(optionQuality({...x,bid:95}).ok,false)
})
test('briefings deduplicate without sending external messages',async()=>{
 const store=new Map(),time=t-3600000
 const report=async()=>({enabled:true,insights:analyse([],time)})
 const cmd=async([,key,v])=>{if(store.has(key))return null;store.set(key,v);return 'OK'}
 await brief(time,report,cmd,{})
 await brief(time+60000,report,cmd,{})
 assert.equal(store.size,2)
 assert.match([...store.values()].at(-1),/Morning/)
})

test('trial only runs for approved IDs, separate account and wider target',()=>{
 const rows=[]
 allocate(rows,[candidate()],t,false,{},[],['S1'])
 const trial=rows.find(r=>r.version==='2.1')
 assert.equal(trial.source,'Trial-S1')
 assert.ok(trial.target>plan.target&&trial.funded)
 assert.equal(rows.filter(x=>x.version==='2.1').length,1)
 assert.equal(analyse(rows,t).experiments[0].source,'S1')
})
test('missing close reserves capital without inventing a realised loss',()=>{
 const rows=[],r=simulate(rows,a,{...plan,source:'Master'},t)
 settle(r,t+60000,null,'Unobserved close')
 const data=analyse(rows,t+60000)
 assert.equal(data.account.reserve,r.cost)
 assert.equal(data.account.risk.reason,'Unresolved trade')
 assert.equal(data.periods.Today.net,0)
 assert.equal(data.periods.Today.missing,1)
})
