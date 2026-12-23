const main=document.querySelector('main')
const api=async body=>{
 const r=await fetch('/api/auth',body?{method:'POST',headers:{'Content-Type':'application/json','X-Laxmi':'1'},body:JSON.stringify(body)}:{cache:'no-store'})
 const data=await r.json()
 if(!r.ok)throw Error(data.error)
 return data.signedIn
}
function login(error=''){
 main.innerHTML='<section class="login"><h1>Welcome back</h1><p>Sign in to your Laxmi account</p><form><label>Username<input name="username" autocomplete="username" autocapitalize="none" required></label><label>Password<input type="password" name="password" autocomplete="current-password" required></label><button class="primary full">Sign in</button><p class="red" role="alert"></p></form></section>'
 const f=main.querySelector('form'),msg=f.querySelector('[role=alert]')
 msg.textContent=error
 f.onsubmit=async e=>{
 e.preventDefault()
 f.querySelector('button').disabled=true
 try{
 if(await api(Object.fromEntries(new FormData(f))))location.reload()
 }catch(err){msg.textContent=err.message}
 finally{f.querySelector('button').disabled=false}
 }
}
try{
 if(await api()){
 await import('./live.js')
 async function check(){
 try{if(await api())return}catch{}
 location.reload()
 }
 setInterval(check,60000)
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)check()})
 window.addEventListener('pageshow',e=>{if(e.persisted)check()})
 }else login()
}catch(e){login(e instanceof SyntaxError?'Start the Laxmi server or use the deployed site.':e.message)}
