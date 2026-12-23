import './build.js'
import http from 'node:http'
import {readFile} from 'node:fs/promises'
import runner from './api/runner.js'
import journal from './api/journal.js'
import market from './api/market.js'
import auth from './api/auth.js'
import quotes from './api/quotes.js'
http.createServer(async(req,res)=>{
 if(['/api/runner','/api/journal','/api/market','/api/auth','/api/quotes'].includes(req.url)){
 res.setHeader('Content-Type','application/json')
 let body=''
 for await(const chunk of req){body+=chunk;if(body.length>(req.url==='/api/journal'?256000:8192))return res.writeHead(413).end()}
 try{req.body=JSON.parse(body||'{}')}catch{return res.writeHead(400).end()}
 res.status=n=>{res.statusCode=n;return res}
 res.json=x=>res.end(JSON.stringify(x))
 return req.url==='/api/runner'?runner(req,res):req.url==='/api/journal'?journal(req,res):req.url==='/api/market'?market(req,res):req.url==='/api/auth'?auth(req,res):quotes(req,res)
 }
 const p=req.url==='/'?'index.html':req.url.slice(1)
 try{
 if(!/^[a-z0-9-]+\.[a-z]+$/.test(p))throw Error()
 const buf=await readFile('dist/'+p)
 res.setHeader('Content-Type',({html:'text/html',css:'text/css',js:'text/javascript',mjs:'text/javascript',png:'image/png',webmanifest:'application/manifest+json'})[p.split('.')[1]])
 res.end(buf)
 }catch{res.writeHead(404).end()}
}).listen(4287,'127.0.0.1',()=>console.log('http://127.0.0.1:4287'))
