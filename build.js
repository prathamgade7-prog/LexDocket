import {mkdirSync,copyFileSync} from 'node:fs'
mkdirSync('dist',{recursive:true})
for(const p of ['finance.mjs','portfolio.mjs','reports.mjs','lab.mjs','research.js','live.js','signals.mjs','index.html','style.css','strategies.mjs','login.js','engine.mjs','manifest.webmanifest','sw.js','icon-192.png','icon-512.png'])copyFileSync(p,'dist/'+p)
