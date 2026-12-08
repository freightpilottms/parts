type Offer=Record<string,any>;
type Source={url:string,title:string};
const https=(value:string)=>{try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u:null;}catch{return null;}};
export function offerLink(offer:Offer,sources:Source[]=[]){
 const original=https(String(offer.url||''));
 const source=sources.find(s=>s.url===offer.url);
 const redirect=original?.hostname==='vertexaisearch.cloud.google.com';
 let url=original;
 if(redirect||original?.pathname==='/'){
  const host=(redirect?source?.title:original?.hostname)?.trim().toLowerCase().replace(/^www\./,'');
  const links=String(offer.evidence_quote||'').match(/https:\/\/[^\s|<>"]+/g)||[];
  const direct=links.map(v=>https(v.replace(/[),.;]+$/,''))).find(u=>u&&host&&(u.hostname.replace(/^www\./,'')===host)&&u.pathname!=='/'&&!/\.(jpg|png|webp)(\?|$)/i.test(u.href));
  if(direct)url=direct;
 }
 if(url&&(url.hostname==='olx.ba'||url.hostname.endsWith('.olx.ba'))){
  const id=url.pathname.match(/^\/artikal\/(?:.*-)?(\d{5,})\/?$/)?.[1];
  if(id)url=new URL('https://olx.ba/artikal/'+id);
 }
 return {url:url?.href||'',site:url&&!redirect?url.hostname.replace(/^www\./,''):url&&url.hostname!=='vertexaisearch.cloud.google.com'?url.hostname.replace(/^www\./,''):source?.title||'Otvori oglas'};
}
