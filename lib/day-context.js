import {inflateRawSync} from 'node:zlib'
import {dayContextKey} from './day-trader.js'
import {keys} from './paper-runner.js'
import {clock,dateKey} from '../finance.mjs'
const urls={
 news:'https://archives.nseindia.com/content/RSS/Online_announcements.xml',
 analyst:'https://nsearchives.nseindia.com/content/RSS/Integrated_Filing_Financials.xml',
 india:'https://nsearchives.nseindia.com/content/RSS/InsiderTrading.xml'
}
const clean=x=>String(x||'').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/<[^>]*>/g,' ').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/\s+/g,' ').trim().slice(0,400)
const tag=(value,name)=>clean(value.match(new RegExp('<'+name+'(?:\\s[^>]*)?>([\\s\\S]*?)</'+name+'>','i'))?.[1])
export function parseRSS(xml){
 if(!/<rss\b/i.test(xml))throw Error('Invalid RSS')
 return [...xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)].slice(0,30).map(([,x])=>({title:tag(x,'title'),description:tag(x,'description'),date:tag(x,'pubDate')})).filter(x=>x.title)
}
export function parsePTR(xml){
 if(!/<Member\b/i.test(xml))throw Error('Invalid filing index')
 const rows=[...xml.matchAll(/<Member\b[^>]*>([\s\S]*?)<\/Member>/gi)].map(([,x])=>({name:tag(x,'First')+' '+tag(x,'Last'),last:tag(x,'Last'),date:tag(x,'FilingDate'),type:tag(x,'FilingType'),id:tag(x,'DocID')})).filter(x=>x.type==='P'&&/^\d+$/.test(x.id)).sort((a,b)=>(Date.parse(b.date)||0)-(Date.parse(a.date)||0))
 // Include recent Pelosi-specific filings even if other representatives filed later.
 return [...new Map([...rows.filter(x=>x.last.toLowerCase()==='pelosi').slice(0,3),...rows.slice(0,12)].map(x=>[x.id,x])).values()].map(x=>({title:x.name,date:x.date,description:'Periodic transaction report '+x.id}))
}
function zipXML(buf,year){
 // Use ZIP central directory, including archives written with data descriptors.
 let end=-1
 for(let i=buf.length-22;i>=Math.max(0,buf.length-65557);i--)if(buf.readUInt32LE(i)===0x06054b50){end=i;break}
 if(end<0)throw Error('Invalid ZIP')
 let pos=buf.readUInt32LE(end+16)
 for(let n=0;n<buf.readUInt16LE(end+10);n++){
 if(pos+46>buf.length||buf.readUInt32LE(pos)!==0x02014b50)throw Error('Invalid ZIP entry')
 const method=buf.readUInt16LE(pos+10),size=buf.readUInt32LE(pos+20),outSize=buf.readUInt32LE(pos+24),nameLen=buf.readUInt16LE(pos+28),extra=buf.readUInt16LE(pos+30),comment=buf.readUInt16LE(pos+32),off=buf.readUInt32LE(pos+42)
 const name=buf.toString('utf8',pos+46,pos+46+nameLen)
 if(name===year+'FD.xml'){
 if(outSize>16e6||off+30>buf.length||buf.readUInt32LE(off)!==0x04034b50)throw Error('Invalid XML entry')
 const start=off+30+buf.readUInt16LE(off+26)+buf.readUInt16LE(off+28)
 if(start+size>buf.length)throw Error('Incomplete XML')
 const data=buf.subarray(start,start+size)
 return (method===8?inflateRawSync(data,{maxOutputLength:16e6}):method===0?data:Buffer.alloc(0)).toString('utf8')
 }
 pos+=46+nameLen+extra+comment
 }
 throw Error('Missing filing index')
}
async function fetchBounded(url,fetcher){
 const r=await fetcher(url,{redirect:'error',signal:AbortSignal.timeout(7000),headers:{'User-Agent':'Laxmi private paper research','Accept':'application/xml, application/zip, */*'}})
 if(!r.ok||Number(r.headers.get('content-length'))>24e6)throw Error('Feed unavailable')
 const chunks=[];let len=0
 for await(const chunk of r.body){len+=chunk.length;if(len>24e6)throw Error('Feed too large');chunks.push(chunk)}
 return Buffer.concat(chunks)
}
export async function refreshDayContext(t,redis,fetcher=fetch){
 if(clock(t)%15!==0)return
 const [enabled,raw]=await redis(['MGET',keys[4],dayContextKey])
 if(!enabled)return
 const old=raw?JSON.parse(raw):{},out={...old}
 await Promise.all(Object.entries(urls).map(async([key,url])=>{
 try{out[key]={time:t,items:parseRSS((await fetchBounded(url,fetcher)).toString('utf8')),status:'Received'}}catch{out[key]={...old[key],status:'Unavailable; last successful data retained'}}
 }))
 if(!old.us?.time||dateKey(old.us.time)!==dateKey(t)){
 try{const year=dateKey(t).slice(0,4);const data=await fetchBounded('https://disclosures-clerk.house.gov/public_disc/financial-pdfs/'+year+'FD.zip',fetcher)
 out.us={time:t,items:parsePTR(zipXML(data,year)),status:'Received filing index'}}catch{out.us={...old.us,status:'Unavailable; last successful data retained'}}
 }
 await redis(['SET',dayContextKey,JSON.stringify(out)])
}
