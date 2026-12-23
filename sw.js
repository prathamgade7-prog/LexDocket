const name='laxmi-v11',files=['/finance.mjs','/portfolio.mjs','/reports.mjs','/lab.mjs','/research.js','/live.js','/signals.mjs','/','/style.css','/strategies.mjs','/login.js','/engine.mjs','/manifest.webmanifest','/icon-192.png','/icon-512.png']
self.addEventListener('install',e=>e.waitUntil(caches.open(name).then(c=>c.addAll(files))))
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('laxmi-')&&k!==name).map(k=>caches.delete(k))))))
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url)
 if(u.origin===location.origin&&files.includes(u.pathname)&&e.request.method==='GET')
 e.respondWith(fetch(e.request).catch(()=>caches.match(u.pathname)))
})
