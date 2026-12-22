// Standalone replacement for the Claude connector: signs in with Google (GIS token flow)
// and talks straight to the Sheets/Drive REST APIs, answering the same tool calls the app makes.
(()=>{
const SCOPES='https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive';
const KEY='planner-token';
let tok=null,client=null,waiters=[];
try{const t=JSON.parse(localStorage.getItem(KEY)||'null');if(t&&t.exp>Date.now()+60e3)tok=t}catch{}
const gisReady=new Promise(r=>{const s=document.createElement('script');s.src='https://accounts.google.com/gsi/client';s.async=true;s.onload=r;document.head.appendChild(s)});
async function ensureClient(){await gisReady;if(client)return client;
 client=google.accounts.oauth2.initTokenClient({client_id:window.PLANNER_CLIENT_ID,scope:SCOPES,callback:r=>{
  if(r.error){waiters.splice(0).forEach(w=>w.rej(new Error(r.error)));return}
  tok={at:r.access_token,exp:Date.now()+(r.expires_in-60)*1e3};localStorage.setItem(KEY,JSON.stringify(tok));
  hideLogin();waiters.splice(0).forEach(w=>w.res(tok.at))}});return client}
function requestToken(prompt){return new Promise(async(res,rej)=>{waiters.push({res,rej});(await ensureClient()).requestAccessToken({prompt})})}
// login overlay (a popup needs a tap, so the first sign-in is a button)
function showLogin(){if(document.getElementById('glogin'))return;const d=document.createElement('div');d.id='glogin';
 d.innerHTML='<div><b>planner</b><p>Entre com a conta Google da planilha Planner.</p><button>Entrar com Google</button></div>';
 d.style.cssText='position:fixed;inset:0;z-index:99;display:grid;place-items:center;background:#e8ecf4;font-family:inherit;text-align:center';
 d.querySelector('div').style.cssText='background:#fff;border-radius:28px;padding:32px 28px;max-width:300px;box-shadow:0 10px 30px #1b234a14';
 d.querySelector('b').style.cssText='font-size:34px;font-weight:800;letter-spacing:-.04em;color:#16203d';
 d.querySelector('p').style.cssText='color:#5b6478;margin:10px 0 20px';
 d.querySelector('button').style.cssText='border:0;border-radius:999px;padding:13px 22px;background:#16203d;color:#fff;font:600 15px inherit;cursor:pointer';
 d.querySelector('button').onclick=()=>requestToken('consent').catch(()=>{});document.body.appendChild(d)}
function hideLogin(){document.getElementById('glogin')?.remove()}
async function token(){if(tok&&tok.exp>Date.now())return tok.at;
 // expired: try a silent refresh first, then fall back to the button
 try{return await Promise.race([requestToken(''),new Promise((_,j)=>setTimeout(()=>j(new Error('t')),8000))])}catch{showLogin();return new Promise((res,rej)=>waiters.push({res,rej}))}}
async function api(url,opt={}){const at=await token();
 const r=await fetch(url,{...opt,headers:{Authorization:'Bearer '+at,'Content-Type':'application/json',...(opt.headers||{})}});
 if(r.status===401){tok=null;localStorage.removeItem(KEY);return api(url,opt)}
 const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error?.message||('Erro '+r.status));return j}
const S='https://sheets.googleapis.com/v4/spreadsheets/',DV='https://www.googleapis.com/drive/v3/files';
const tools={
 get_values:i=>api(S+i.spreadsheetId+'/values/'+encodeURIComponent(i.range)+'?valueRenderOption=FORMATTED_VALUE'),
 update_spreadsheet:i=>api(S+i.spreadsheetId+':batchUpdate',{method:'POST',body:JSON.stringify({requests:i.requests})}),
 search_files:async()=>{const q="name contains 'BACKUP Planner' and trashed = false";
  const j=await api(DV+'?pageSize=100&fields=files(id,name,createdTime,capabilities/canTrash)&q='+encodeURIComponent(q));
  return {files:(j.files||[]).map(f=>({...f,title:f.name}))}},
 copy_file:i=>api(DV+'/'+i.fileId+'/copy?fields=id',{method:'POST',body:JSON.stringify({name:i.title})}),
 trash_file:i=>api(DV+'/'+i.fileId,{method:'PATCH',body:JSON.stringify({trashed:true})}),
};
const mcp={callTool:async(srv,tool,input)=>{if(!tools[tool])throw new Error('ferramenta '+tool);return {payload:await tools[tool](input)}}};
window.claude={use:async()=>{if(!(tok&&tok.exp>Date.now())){await new Promise(r=>{if(document.body)r();else addEventListener('DOMContentLoaded',r)});showLogin();
  await new Promise((res,rej)=>waiters.push({res,rej}))}return mcp}};
})();
