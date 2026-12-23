import test from 'node:test'
import assert from 'node:assert/strict'
import market,{session,parseIndices,bars} from '../api/market.js'
import {cookie} from '../lib/session.js'
import {ready,scan} from '../signals.mjs'
import {initial,tick} from '../engine.mjs'
const now=Date.parse('2026-12-16T10:30:20+05:30')
const rows=Array.from({length:22},(_,i)=>({ts:Math.floor(now/60000)*60-(22-i)*60,c:i===21?1002:1000,h:i===21?1003:1001,l:999,v:i===21?200:100}))
test('regular session and master CSV',()=>{
 assert.equal(session(now),true)
 assert.equal(session(now+86400000*3),false)
 assert.equal(session(now+5*3600000),false)
 assert.equal(parseIndices('NSE,NIFTY 50,40000001\nNSE,NIFTY BANK,23\nBSE,SENSEX,9').length,3)
})
test('completed bars, trend, volume and freshness gate',()=>{
 const a={id:'NSE_3045',lot:1,kind:'Equity',bid:1002,ask:1002.1,p:1002,bars:bars([...rows,{ts:rows.at(-1).ts+60,c:1004}],now)}
 assert.equal(a.bars.length,22)
 assert.ok(scan(a,initial(),now))
 assert.equal(ready(a,now+90000),false)
 assert.equal(ready({...a,bid:910},now),false)
 assert.equal(scan({...a,bars:rows.map(x=>({...x,v:100}))},initial(),now),undefined)
})
test('missing quote preserves positions, pending orders and alerts',()=>{
 const s=initial()
 for(const k of ['positions','orders','alerts'])s[k].push({id:'NSE_3045'})
 tick(s,{})
 assert.equal(s.positions.length+s.orders.length+s.alerts.length,3)
})
test('market endpoint with mocked broker and authenticated browser',async()=>{
 const original=Date.now;Date.now=()=>now
 Object.assign(process.env,{LOGIN_HASH:'a'.repeat(32)+':'+'b'.repeat(128),JWT_SECRET:'x'.repeat(40),INDMONEY_TOKEN:'test'})
 const req={method:'POST',headers:{'x-laxmi':'1'}},res={setHeader(){},status(n){this.n=n;return this},json(d){return d}}
 await market(req,res);assert.equal(res.n,401)
 req.headers.cookie=cookie().split(';')[0]
 global.fetch=async url=>{
 const u=new URL(url),ids=u.searchParams.get('scrip-codes')?.split(',')
 let data
 if(url.includes('source=equity'))return {ok:true,text:async()=>'EXCH,TRADING_SYMBOL,SECURITY_ID,SERIES\nNSE,TCS,11536,EQ'}
 if(url.includes('source=index'))return {ok:true,text:async()=>'NSE,NIFTY 50,40000001\nNSE,NIFTY BANK,23\nBSE,SENSEX,9'}
 if(url.includes('expiries'))data=['2026-12-22']
 if(url.includes('/search'))data={instruments:[{expiry:'2026-12-22',lot_size:50}]}
 if(url.includes('option-chain'))data={expiry:'2026-12-22',underlying_ltp:25000,strikes:{25000:{ce:{security_id:42,last_price:48,top_bid_price:47.9,top_ask_price:48.1}}}}
 if(url.includes('quotes/full'))data=Object.fromEntries(ids.map(id=>[id,{live_price:1002,market_depth:{[id]:{depth:[{buy:{price:1002},sell:{price:1002.1}}]}}}]))
 if(url.includes('historical')){assert.ok(ids.length<=5);data=Object.fromEntries(ids.map(id=>[id,{candles:rows}]))}
 return {ok:true,json:async()=>({data})}
 }
 const data=await market(req,res)
 assert.equal(data.items.find(x=>x.kind==='Option').lot,50)
 assert.ok(data.items.some(x=>x.benchmark==='SENSEX'&&x.code.startsWith('BFO_')))
 assert.ok(data.items.some(x=>x.benchmark==='BANK NIFTY'&&x.code.startsWith('NFO_')))
 assert.equal(data.items.find(x=>x.name==='SBI').ask,1002.1)
 assert.ok(data.items.some(x=>x.name==='TCS'))
 assert.equal(data.items[0].bars.length,22)
 Date.now=original
 const els={},ev={}
 global.document={hidden:false,body:{classList:{toggle(){}}},querySelector:k=>els[k]??={},addEventListener:(k,v)=>ev[k]=v}
 global.location={hash:''};global.window={addEventListener(){}}
 global.localStorage={getItem(){},setItem(){}}
 global.setInterval=global.scrollTo=global.setTimeout=()=>{}
 global.fetch=async()=>({ok:true,json:async()=>data})
 await import('../live.js')
 await new Promise(r=>setImmediate(r))
 assert.match(els.main.innerHTML,/NIFTY 50/)
 assert.match(els.main.innerHTML,/Signal from S5/)
 els.dialog.showModal=()=>{els.dialog.open=true}
 global.FormData=class{constructor(){return Object.entries({units:2,type:'Market',stop:995,target:1022})}}
 await ev.click({target:{closest:()=>({dataset:{live:'signal:NSE_3045:S5'}})}})
 assert.match(els.dialog.innerHTML,/data-source="S5"/)
 els.dialog.close=()=>{els.dialog.open=false}
 let saved;global.localStorage.setItem=(k,v)=>saved=JSON.parse(v)
 await ev.submit({preventDefault(){},target:{id:'buy',dataset:{source:'S5',price:1002.1,ts:rows.at(-1).ts}}})
 assert.equal(saved.positions[0].source,'S5')
 for(const k of ['Discover','Options','Portfolio','Alerts','Settings'])await ev.click({target:{closest:()=>({dataset:{live:k}})}})
 assert.doesNotMatch(els.main.innerHTML,/Open demo/)
 await ev.click({target:{closest:()=>({dataset:{live:'Strategies'}})}})
 assert.match(els.main.innerHTML,/Capital at risk now/)
 await ev.click({target:{closest:()=>({dataset:{lab:'Ranking'}})}})
 assert.match(els.main.innerHTML,/Auto paper rankings/)
 assert.match(els.main.innerHTML,/S17 · Multi-timeframe/)
})
