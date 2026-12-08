import {marketAmount} from './market-display';
import {offerLink} from './offer-links';

export function itemOffers(item:Record<string,any>){
 const estimates=item.estimates||{};
 const all=[...(estimates._manual_market_offers||[]),...(estimates._enrichment?.offers||[]),...(estimates._comparables?.offers||[]),...['EU_used','BIH_used','EU_new','BIH_new'].flatMap(key=>estimates[key]?.offers||[]),...(estimates._enrichment?.unverified_offers||[]),...(estimates._comparables?.unverified_offers||[])];
 const descriptive=!!item.part_number&&(String(item.part_number).replace(/[^a-z0-9]/gi,'').length<6||String(item.part_number).startsWith('INT-'));
 return all.filter(o=>!descriptive||o.comparison===true).map(offer=>({...offer,link:offerLink(offer,item.sources||[])})).filter((offer,index,rows)=>offer.link.url&&rows.findIndex(o=>o.link.url===offer.link.url&&o.condition===offer.condition&&o.market===offer.market)===index);
}

// Keep unavailable priced listings as orientation. Cited blocked pages remain approximate;
// confirmed 404 pages and identity conflicts never become clickable references.
export function pricedListingOffers(offers:Record<string,any>[]){
 return offers.filter(o=>!o.exclusion_reason&&o.originality!=='aftermarket'&&Number(o.price)>0&&((o.link_status==='matched'&&o.price_verified===true)||(o.price_basis==='search_reference'&&['matched','blocked','unavailable'].includes(o.link_status))));
}

// Keep a compact, balanced list. Live prices outrank indexed estimates;
// marketplace preference only breaks ties in evidence quality.
export function selectedListingOffers(offers:Record<string,any>[]){
 const site=(o:any)=>{try{return new URL(o.link?.url||o.url).hostname.replace(/^www\./,'');}catch{return '';}};
 const score=(o:any)=>(o.price_verified===true?100:0)+(o.availability==='unavailable'?-40:0)+(o.identity_reviewed===true?15:0)+(o.comparison?-20:0)+(o.verified_original_oem?10:0)+(['olx.ba','njuskalo.hr'].includes(site(o))?5:0);
 const identity=(o:any)=>{const url=offerLink(o).url;try{const u=new URL(url);if(/(^|\.)(?:rrr\.lt|ovoko\.[a-z.]+)$/.test(u.hostname)){const sku=u.pathname.match(/\/([a-z]{2,6}\d{2,})-/i)?.[1];if(sku)return 'ovoko:'+sku.toLowerCase();}}catch{}return url;};
 const rows=pricedListingOffers(offers).filter(o=>['EUR','BAM'].includes(o.currency)).sort((a,b)=>score(b)-score(a)).filter((o,i,all)=>all.findIndex(x=>identity(x)===identity(o)&&x.condition===o.condition&&x.market===o.market)===i);
 return ['BIH','EU'].flatMap(market=>{
  const candidates=rows.filter(o=>o.market===market),chosen:Record<string,any>[]=[];
  for(const condition of ['used','new']){const best=candidates.find(o=>o.condition===condition);if(best)chosen.push(best);}
  for(const o of candidates){if(chosen.length>=3)break;if(!chosen.includes(o)&&!chosen.some(x=>(x.link?.url||x.url)===(o.link?.url||o.url)))chosen.push(o);}
  return chosen.sort((a,b)=>score(b)-score(a));
 });
}

export function newOfferReference(offers:Record<string,any>[],market:string){
 const rows=selectedListingOffers(offers).filter(o=>!['not_found','mismatch'].includes(o.link_status)&&o.price_basis!=='excluded'&&o.market===market&&o.condition==='new'&&o.originality!=='aftermarket'&&(o.price_verified===true||o.price_basis==='search_reference'));
 const values=rows.map(o=>marketAmount(Number(o.price),o.currency,market,o.eur_rate)).filter((v):v is number=>v!==null&&v>0).sort((a,b)=>b-a).slice(0,3);
 return values.length?{value:values.reduce((a,b)=>a+b,0)/values.length,count:values.length}:null;
}

// Listing targets chosen by the owner; these are not completed-sale averages.
// Keep observed used offers separate; BiH new prices provide a 70% used estimate.
export function usedOfferSummary(offers:Record<string,any>[]){
 const used=selectedListingOffers(offers).filter(o=>!['not_found','mismatch'].includes(o.link_status)&&o.price_basis!=='excluded'&&(o.price_eligible!==false||o.user_price_reference===true)&&(o.price_verified!==false||o.price_basis==='search_reference')&&o.condition==='used'&&o.originality!=='aftermarket');
 const values=(market:string)=>used.filter(o=>o.market===market).map(o=>marketAmount(Number(o.price),o.currency,market,o.eur_rate)).filter((v):v is number=>v!==null&&Number.isFinite(v)&&v>0).sort((a,b)=>b-a);
 const euValues=values('EU'),bihValues=values('BIH'),top=euValues.slice(0,3);
 const round=(v:number)=>Math.round(v*100)/100;
 const eu=top.length?{value:round(top.reduce((a,b)=>a+b,0)/top.length),count:top.length}:null;
 let bih=bihValues.length?{value:round(bihValues[0]),count:bihValues.length,approximate:used.some(o=>o.market==='BIH'&&(o.price_basis==='search_reference'||o.user_price_reference===true||o.availability==='unavailable'))}:eu?{value:round(eu.value*1.95583),count:eu.count,approximate:true}:null;
 const newBih=newOfferReference(offers,'BIH');
 if(newBih)bih={value:round(newBih.value*0.7),count:newBih.count,approximate:true};
 const estimate=bih?{value:bih.value,reason:newBih?'Okvirna procjena: 70% BiH cijene novog dijela.':used.some(o=>o.market==='BIH'&&o.user_price_reference===true)?'Orijentir prema ručno potvrđenom uzorku cijene.':bih.approximate?(bihValues.length?'Okvirna procjena prema BiH ponudama polovnih dijelova.':'Okvirna procjena prema EU ponudama polovnih dijelova.'):'Najviša pronađena BiH ponuda polovnog dijela.'}:null;
 return {eu,bih,estimate};
}
