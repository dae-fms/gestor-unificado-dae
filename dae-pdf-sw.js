/* Gestor DAE — ponte local para leitura privada de PDFs. Nenhum token ou PDF é gravado em cache. */
const sessions=new Map();
const scope=new URL(self.registration.scope);
const route=scope.pathname+'__dae_pdf__/';
const endpoint='https://oobalttspqrcweahrcbv.supabase.co/functions/v1/dae-anexos';
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('message',event=>{
 const d=event.data,source=event.source;if(!d||!source?.id||!source.url)return;
 const origin=new URL(source.url);if(origin.origin!==scope.origin||!origin.pathname.startsWith(scope.pathname))return;
 const id=d.id;if(typeof id!=='string'||!/^[-a-f0-9]{36}$/.test(id))return;
 if(d.type==='dae-pdf-open'){
  if(!['contratos','emendas'].includes(d.module)||!(/^[A-Za-z0-9_.:-]{1,180}$/).test(d.recordId)||!(/^[a-f0-9-]{36}__[A-Za-z0-9_-]{1,300}\.pdf$/).test(d.file)||typeof d.token!=='string'||d.token.length>10000||typeof d.apikey!=='string'||!d.apikey.startsWith('sb_publishable_'))return;
  for(const [key,s] of sessions)if(s.owner===source.id||s.expires<Date.now()){s.abort.abort();sessions.delete(key)}
  sessions.set(id,{owner:source.id,module:d.module,recordId:d.recordId,file:d.file,token:d.token,apikey:d.apikey,expires:Date.now()+15*60*1000,abort:new AbortController()});
  event.ports[0]?.postMessage({ok:true});
 }else if(d.type==='dae-pdf-close'){const s=sessions.get(id);if(s?.owner===source.id){s.abort.abort();sessions.delete(id)}}
});
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url);if(url.origin!==scope.origin||!url.pathname.startsWith(route))return;
 const id=url.pathname.slice(route.length).split('/')[0];if(!/^[-a-f0-9]{36}$/.test(id))return;
 event.respondWith((async()=>{
  const s=sessions.get(id);const owner=s&&await self.clients.get(s.owner);
  if(!s||!owner||s.expires<Date.now()){if(s){s.abort.abort();sessions.delete(id)}return new Response('Visualização expirada. Reabra o documento.',{status:410,headers:{'Cache-Control':'no-store'}})}
  try{
   const range=event.request.headers.get('range');const query=new URLSearchParams({op:'stream',module:s.module,id:s.recordId,file:s.file});
   const response=await fetch(endpoint+'?'+query,{method:'POST',headers:{apikey:s.apikey,'x-firebase-token':s.token,...(range?{Range:range}:{})},signal:s.abort.signal,cache:'no-store'});
   if(!response.ok){owner.postMessage({type:'dae-pdf-stream-status',id,ok:false});return new Response('Falha na transmissão do PDF.',{status:response.status,headers:{'Cache-Control':'no-store'}})}
   const headers=new Headers({'Content-Type':'application/pdf','Content-Disposition':'inline','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
   for(const k of ['content-length','content-range','accept-ranges']){const v=response.headers.get(k);if(v)headers.set(k,v)}
   owner.postMessage({type:'dae-pdf-stream-status',id,ok:true,partial:response.status===206});
   return new Response(response.body,{status:response.status,headers});
  }catch{owner.postMessage({type:'dae-pdf-stream-status',id,ok:false});return new Response('Não foi possível transmitir o PDF.',{status:502,headers:{'Cache-Control':'no-store'}})}
 })());
});
