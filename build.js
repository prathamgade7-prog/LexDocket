import {mkdirSync,copyFileSync} from 'node:fs'
mkdirSync('dist',{recursive:true})
for(const p of ['finance.mjs','portfolio.mjs','reports.mjs','lab.mjs','research.js','live.js','signals.mjs','index.html','style.css','strategies.mjs','login.js','engine.mjs','manifest.webmanifest','sw.js','icon-192.png','icon-512.png'])copyFileSync(p,'dist/'+p)
// Provision the existing idempotent shared schedule on a real production deployment.
// Do not contact QStash/Redis from local builds or preview deployments.
if(process.env.VERCEL==='1'&&process.env.VERCEL_ENV==='production'){
 const {connection}=await import('./lib/redis.js')
 const {configured}=await import('./lib/session.js')
 if(connection()&&configured()&&process.env.QSTASH_TOKEN?.trim()){
 try{const {provisionRunner}=await import('./api/runner.js');await provisionRunner();console.log('Background paper schedule provisioned.')}
 catch{console.warn('Background schedule provisioning failed; verify production environment and QStash delivery.')}
 }else console.warn('Background schedule not provisioned: production credentials are incomplete.')
}
