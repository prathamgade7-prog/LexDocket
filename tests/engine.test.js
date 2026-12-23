import test from 'node:test'
import assert from 'node:assert/strict'
import {initial,enter,close,tick,fee,replay} from '../engine.mjs'
const a={id:0,lot:50,name:'Call',bid:47.85,ask:48.15,p:48}
test('buy and gap stop reconcile',()=>{
 const s=initial()
 enter(s,a,50,40,65)
 tick(s,[{...a,bid:32}])
 assert.equal(s.cash,100000-48.15*50-fee(48.15,50)+32*50-fee(32,50,a,true))
 assert.equal(s.positions.length,0)
 assert.throws(()=>close(s,a))
})
test('lot, size, risk and lock',()=>{
 const s=initial()
 for(const q of [1,100,0,-50])assert.throws(()=>enter(s,a,q,40,65))
 s.lock=true;assert.throws(()=>enter(s,a,50,40,65))
})
test('limit waits and fills once, alert fires once',()=>{
 const s=initial();s.alerts.push({id:0,up:false,price:47})
 enter(s,a,50,40,65,46)
 tick(s,[a]);assert.equal(s.fills.length,0)
 const b={...a,p:45,ask:45.15,bid:44.85}
 tick(s,[b]);tick(s,[b])
 assert.equal(s.fills.length,1);assert.equal(s.fills[0].price,45.15)
 assert.equal(s.alerts.length,0)
 assert.throws(()=>enter(s,a,50,40,65))
})
test('replay charges both sides',()=>assert.deepEqual(replay(Array.from({length:20},(_,i)=>i+100)),{trades:1,wins:1,profit:4.15}))
