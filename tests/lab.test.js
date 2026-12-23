import test from 'node:test'
import assert from 'node:assert/strict'
import {simulate,update,rank,replayHistory,replayChains,forward} from '../lab.mjs'
import {cookie} from '../lib/session.js'
import journal from '../api/journal.js'
const time=Date.parse('2026-12-16T09:15:00+05:30')
const asset={id:'NSE_3045',code:'NSE_3045',kind:'Equity',lot:1,name:'SBI',ask:100,bid:99.95}
const plan={source:'S1',q:10,stop:97,target:106,ts:time/1000}
test('one account per rule, repeated signals and risk skips',()=>{
 const r=[]
 simulate(r,asset,plan,time);simulate(r,asset,plan,time)
 simulate(r,asset,{...plan,source:'S2'},time)
 simulate(r,asset,{...plan,ts:plan.ts+60},time+60000)
 assert.equal(r.length,3);assert.equal(r.filter(x=>x.funded).length,2)
 update(r,{[asset.id]:{bid:106}},time+120000)
 assert.equal(r[2].outcome,'Target')
 assert.equal(rank(r).find(x=>x.source==='S1').net,54.9)
 assert.equal(rank(r)[0].qualified,false)
})
test('no manufactured overnight exits or trades on lock',()=>{
 const rows=[]
 simulate(rows,asset,plan,time,100,true)
 simulate(rows,asset,{...plan,source:'S2'},time)
 update(rows,{},time+86400000)
 assert.equal(rows[0].reason,'Paused')
 assert.equal(rows[1].pnl,undefined)
 assert.equal(rank(rows).find(r=>r.source==='S2').missing,1)
})
test('realised drawdown and minimum session count',()=>{
 const rows=Array.from({length:30},(_,i)=>({source:'S3',funded:true,start:time+i*86400000,end:time+i*86400000+60000,pnl:i===2?-12:10}))
 const r=rank(rows)[0]
 assert.equal(r.dd,12);assert.equal(r.qualified,true);assert.equal(r.wins,29)
})
const bars=Array.from({length:24},(_,i)=>({ts:time/1000+i*60,o:i>=22?101:100,h:i===23?110:i>=21?101.2:100.2,l:i===23?90:i===22?100.9:99.8,c:i>=21?101:100,v:i===21?400:100}))
test('replay uses next open and stop first for ambiguous candle',()=>{
 const rows=replayHistory({stocks:[{...asset,daily:[],bars}],indexDaily:[]})
 const r=rows.find(x=>x.source==='S5')
 assert.equal(r.start,time+22*60000);assert.equal(r.outcome,'Stop');assert.ok(r.pnl<0)
})
test('archived options replay uses correct underlying and recorded Greeks',()=>{
 const t=time+22*60000
 const leg={...asset,kind:'Option',name:'SENSEX CE',benchmark:'SENSEX',side:'ce',prev:99,ask:101,bid:100.95,p:101,volume:1000,oi:200,previousOI:100,pcr:1.3,delta:.48,bars:bars.slice(0,22)}
 const items=[leg,{name:'SENSEX',kind:'Index',prev:500,p:505},{name:'NIFTY 50',kind:'Index',prev:100,p:99}]
 const rows=replayChains([{time:t,items}])
 assert.ok(rows.some(x=>x.source==='S13'))
 assert.ok(rows.some(x=>x.source==='S11'))
 const paused=[];forward(paused,items,[leg],t,true)
 assert.ok(paused.every(x=>!x.funded))
})
