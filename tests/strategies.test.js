import test from 'node:test'
import assert from 'node:assert/strict'
import {initial,enter,tick,close} from '../engine.mjs'
import {rules,opportunities,performanceRows,names} from '../strategies.mjs'
const start=Date.parse('2026-12-16T09:15:00+05:30')/1000
const series=prices=>prices.map((c,i)=>({ts:start+60*i,c,h:c+.2,l:c-.2,v:i===prices.length-1?300:100}))
const flat=Array(59).fill(100)
const a={kind:'Equity',id:'NSE_3045',name:'SBI',bars:series([...flat,103]),bid:103,ask:103.05,p:103,lot:1}
const base=Array.from({length:370},(_,i)=>({ts:start-86400*(370-i),h:100.5,l:99,c:i===369?100.4:100}))
const index={name:'NIFTY 50',prev:100,p:102,daily:base.map(x=>({...x,c:100}))}
const option={...a,kind:'Option',oi:200,previousOI:100,volume:1200,pcr:1.5,delta:.51,side:'ce',prev:100}
test('all 17 rules can trigger with suitable inputs',()=>{
 const rising=series(flat.map((_,i)=>100+i*.04).concat(104))
 rising.at(-1).l=101
 const reversal=series(flat.map((_,i)=>100-i*.1).concat(94.9))
 reversal.at(-1).l=94
 const samples=[{...a,daily:base},{...a,bars:rising},{...a,bars:reversal},option,{...option,previousOI:300},
 {...a,daily:base.map((x,i)=>({...x,c:i===369?103:100})),bars:series([...flat,104])}]
 const hits=new Set(samples.flatMap(x=>rules(x,[index,x]).map(h=>h.source)))
 assert.deepEqual(names.map((_,i)=>'S'+(i+1)).filter(id=>!hits.has(id)),[])
})
test('multiple sources share one order and stale signals are blocked',()=>{
 const t=(a.bars.at(-1).ts+70)*1000
 const plans=opportunities(a,[a],initial(),t)
 assert.ok(plans.length>1)
 assert.deepEqual(opportunities(a,[a],initial(),t+180000),[])
})
test('attribution survives limits, target, manual exit, losses and old fills',()=>{
 const s=initial()
 enter(s,a,4,99,114,102,'S2')
 tick(s,{[a.id]:{...a,ask:102,bid:101.9}})
 assert.equal(s.positions[0].source,'S2')
 assert.equal(performanceRows(s,()=>null)[1].open,null)
 tick(s,{[a.id]:{...a,bid:115}})
 enter(s,a,4,99,114,0,'S2')
 close(s,{...a,bid:97})
 s.fills.push({side:'Sell',profit:12})
 const rows=performanceRows(s,()=>null)
 assert.equal(rows[1].profit,47.13)
 assert.equal(rows[1].loss,-29.05)
 assert.equal(rows[1].net,18.08)
 assert.equal(rows.at(-1).net,12)
 assert.equal(rows.reduce((n,r)=>n+r.count,0),3)
})

