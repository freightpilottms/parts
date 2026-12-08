import {itemOffers,usedOfferSummary,newOfferReference} from './used-offer-summary';
import {vehiclePairs} from './vehicle-filters';
import {marketAmount} from './market-display';
import {offerLink} from './offer-links';
type Item = Record<string,any>;
export type Comparison = {type:'sale'|'asking'|'similar',median:number,count:number};
const positive=(v:unknown)=>Number.isFinite(Number(v))&&Number(v)>0?Number(v):0;
const plain=(s:unknown)=>String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d');

export function headlightBand(item:Item){
 const name=plain(item.name), vehicle=plain(item.vehicle);
 if(!/\b(?:lijevi|desni) far\b/.test(plain(item.category))&&!/\b(?:far|headlight|scheinwerfer)\b/.test(name))return null;
 if(/sijalic|zarulj|bulb|cover|bracket|repair|damaged|broken|pair|retrofit|bez matrix|non.matrix|modul|balast|ballast|nosac|staklo|poklop|kucist|leca|socivo|projektor|poprav|ostec|slomljen|neispravan|\bpar\b|\bset\b|aftermarket|zamjensk|kopij/.test(name))return null;
 if(/\bmatrix\b|\bmatriks\b/.test(name))return {label:'Matrix',low:1000,high:3000};
 if(/\bbi[\s-]?(?:xenon|ksenon)/.test(name))return {label:'Bi-xenon',low:600,high:1000};
 const years=(vehicle+' '+name).match(/\b(?:19|20)\d{2}\b/g)?.map(Number);
 if(/\bh[ -]?7\b/.test(name)&&years?.length&&Math.min(...years)>=2015)return {label:'H7, 2015+',low:350,high:500};
 return null;
}

export function usedValue(item:Item,reference:Comparison|null,bih:number,eu:number):{value:number,reason:string}|null{
 if(item.estimates?._scan_fitment==='pending'){
  const value=usedValue({...item,estimates:{}},null,0,0);
  return value?{...value,reason:'Okvirna procjena; OEM i vozilo nisu kataloški potvrđeni. '+value.reason}:null;
 }
 const market=usedOfferSummary(item.market_offers||itemOffers(item));
 if(market.estimate)return market.estimate;
 // Prefer observed local OEM prices and completed sales of this exact part.
 if(positive(bih))return {value:bih,reason:'Potvrđena BiH ponuda polovnog originala istog OEM broja.'};
 if(reference?.type==='sale')return {value:reference.median,reason:'Medijan ostvarenih prodaja istog OEM broja ('+reference.count+').'};
 const band=headlightBand(item),ask=positive(item.price);
 const sources:{value:number,weight:number,label:string}[]=[];
 if(eu>0)sources.push({value:eu,weight:3,label:'EU polovno OEM, preračunato u KM'});
 if(band)sources.push({value:(band.low+band.high)/2,weight:2,label:band.label+' ('+band.low+'–'+band.high+' KM)'});
 if(reference)sources.push({value:reference.median,weight:reference.type==='similar'?3:1,label:reference.type==='similar'?'prodaje sličnih dijelova':'tražene cijene istog broja'});
 if(ask)sources.push({value:ask,weight:1,label:'prodajna cijena '+ask+' KM'});
 if(!sources.length)return null;
 // A mistyped asking price should not overwhelm a known technology range.
 const total=sources.reduce((sum,s)=>sum+s.weight*(band&&s.label.startsWith('prodajna cijena')?Math.max(band.low,Math.min(band.high,s.value)):s.value),0);
 const newReference=newOfferReference(item.market_offers||itemOffers(item),'BIH');
 return {value:Math.min(newReference?.value||Infinity,Math.round(total/sources.reduce((sum,s)=>sum+s.weight,0)*100)/100),reason:sources.map(s=>s.label).join(' · ')+(band&&ask&&(ask<band.low||ask>band.high)?' · prodajna cijena u računu ograničena na raspon fara.':'.')};
}
export function median(values:number[]){
 const sorted=values.filter(v=>v>0).sort((a,b)=>a-b),n=sorted.length;
 return n?(sorted[Math.floor(n/2)]+sorted[Math.floor((n-1)/2)])/2:0;
}
export function comparisons(rows:Item[],item:Item){
 const peers=rows.filter(r=>r.id!==item.id&&r.eligible!==false);
 const exact=peers.filter(r=>r.normalized===item.normalized);
 const observed=(r:Item)=>r.recent===true;
 const sales=exact.filter(r=>observed(r)&&r.status==='sold').map(r=>positive(r.sold_price)).filter(Boolean);
 const asking=exact.filter(r=>observed(r)&&r.status==='available').map(r=>positive(r.price)).filter(Boolean);
 const similar=peers.filter(r=>r.normalized!==item.normalized&&observed(r)&&r.status==='sold'&&comparablePart(r,item)).map(r=>positive(r.sold_price)).filter(Boolean);
 const sample=item.estimates?._scan_fitment==='pending'?[]:sales.length?sales:similar.length>=3?similar:[];
 const clean=trimOutliers(sample);
 let salesAverage:{value:number,count:number,basis:string,reason:string,low?:number,high?:number}|null=clean.length?{value:Math.round(clean.reduce((a,b)=>a+b,0)/clean.length*100)/100,count:clean.length,basis:sales.length?'exact':'similar',reason:(sales.length?'Ostvarene prodaje istog OEM broja':'Ostvarene prodaje usporedivog dijela i vozila')+' u posljednjih 12 mjeseci; KM.',low:Math.min(...clean),high:Math.max(...clean)}:null;
 if(!salesAverage&&item.estimates?._scan_fitment!=='pending')salesAverage=marketFallback(item);
 const localMarket=(row:Item)=>row.local_market||row.estimates?.BIH_used;
 const localDate=(row:Item)=>row.market_date||row.estimates?._enrichment?.updated_at;
 const localValid=(row:Item)=>(row.market_status||row.estimates?._enrichment?.status)!=='failed'&&localMarket(row)?.basis==='verified_original_oem'&&positive(localMarket(row)?.value)&&localMarket(row)?.count>0&&Date.now()-Date.parse(localDate(row)||'')<90*86400000;
 if(!salesAverage&&item.estimates?._scan_fitment!=='pending'){
  const local=[item,...exact].find(localValid);
  if(local){const market=localMarket(local);salesAverage={value:Number(market.value),count:market.count,basis:'bih_offers',reason:'Prosjek potvrđenih BiH oglasa polovnog originala istog OEM broja; tražene, ne ostvarene cijene.'};}
 }
 if(!salesAverage&&item.estimates?._scan_fitment!=='pending')salesAverage=marketFallback(item,exact);
 const reference:Comparison|null=sales.length?{type:'sale',median:median(sales),count:sales.length}:asking.length?{type:'asking',median:median(asking),count:asking.length}:similar.length>=3?{type:'similar',median:median(trimOutliers(similar)),count:similar.length}:null;
 return {reference,salesAverage,newBih:median(exact.map(r=>positive(r.new_bih))),newEu:median(exact.map(r=>positive(r.new_eu))),bih:median(exact.map(r=>positive(r.bih))),eu:median(exact.map(r=>positive(r.eu)))};
}

export function marketFallback(item:Item,exact:Item[]=[]){
 const fresh=(date:unknown)=>{const age=Date.now()-Date.parse(String(date||''));return age>=-86400000&&age<90*86400000;};
 const current={...item,estimates:{...item.estimates,_enrichment:fresh(item.market_date||item.estimates?._enrichment?.updated_at)?item.estimates?._enrichment:undefined,_comparables:fresh(item.estimates?._comparables?.updated_at)?item.estimates?._comparables:undefined}};
 const savedOffers=item.market_offers||itemOffers(item);
 const persisted=savedOffers.some((o:any)=>o.link_status||o.price_basis||o.price_verified!==undefined);
 const ownOffers=persisted?savedOffers:item.market_offers?(fresh(item.market_date)?item.market_offers:[]):itemOffers(current);
 const summary=usedOfferSummary(ownOffers);
 if(summary.estimate){const local=ownOffers.filter((o:any)=>o.market==='BIH'&&o.condition==='used'&&(o.price_eligible!==false||o.user_price_reference===true));return {value:summary.estimate.value,count:summary.bih!.count,basis:newOfferReference(ownOffers,'BIH')?'bih_new_reference':local.length?(local.every((o:any)=>o.comparison)?'bih_similar':'bih_reference'):'eu_reference',reason:summary.estimate.reason};}
 // Do not revive offers excluded by the visible-list policy.
 if(ownOffers.some((o:any)=>o.link_status||o.price_basis||o.price_verified!==undefined))return null;
 const rows=[item,...exact].filter(row=>(row.market_status||row.estimates?._enrichment?.status)!=='failed'&&fresh(row.market_date||row.estimates?._enrichment?.updated_at));
 const offers=rows.flatMap(row=>[...(row.market_offers||row.estimates?._enrichment?.offers||[]),...(fresh(row.estimates?._comparables?.updated_at)?row.estimates._comparables.offers||[]:[])].map((o:any)=>({...o,url:offerLink(o,row.sources||[]).url})))
  .filter((o:any,i:number,all:any[])=>o.price_basis!=='excluded'&&!['not_found','mismatch'].includes(o.link_status)&&o.price_eligible!==false&&o.condition==='used'&&['BIH','EU'].includes(o.market)&&o.url&&['original','unconfirmed'].includes(o.originality|| (o.verified_original_oem?'original':''))&&all.findIndex(x=>x.url===o.url)===i);
 const local=offers.filter(o=>o.market==='BIH');
 const comparable=fresh(item.estimates?._comparables?.updated_at)?(item.estimates?._comparables?.offers||[]).filter((o:any)=>o.price_eligible!==false&&o.condition==='used'&&(o.verification==='grounded_comparable'||(o.verification==='product_page'&&o.price_verified===true))&&o.currency==='BAM'&&o.price>0):[];
 const european=offers.filter(o=>o.market==='EU');
 const selected=local.length?local:comparable.length>0?comparable:european;
 let values=selected.map((o:any)=>marketAmount(Number(o.price),o.currency,'BIH',o.eur_rate)).filter((v:any):v is number=>Number.isFinite(v)&&v>0);
 let basis=local.length?'bih_reference':comparable.length>0?'bih_similar':'eu_reference';
 if(!values.length){
  const eu=rows.map(r=>r.eu_market||r.estimates?.EU_used).find(m=>m?.basis==='verified_original_oem'&&positive(m.value)&&m.count>0);
  if(!eu)return null;
  return {value:Number(eu.value),count:eu.count,basis:'eu_reference',reason:'Okvirni orijentir iz EU oglasa istog OEM broja, preračunato u KM; nije potvrđena BiH prodajna cijena.'};
 }
 values=trimOutliers(values);
 return {value:Math.round(median(values)*100)/100,count:values.length,basis,low:Math.min(...values),high:Math.max(...values),reason:basis==='bih_similar'?'Okvirna cijena: medijan BiH oglasa sličnog polovnog dijela iste generacije i izvedbe; godište/OEM treba potvrditi. Nije ostvarena prodaja.':basis==='bih_reference'?'Orijentir iz BiH oglasa istog broja; originalnost nije potvrđena za sve ponude.':'Orijentir iz EU oglasa istog broja, preračunato u KM; originalnost može biti nepotvrđena, nije potvrđena BiH prodajna cijena.'};
}

// Similarity is deliberately conservative: do not mix lamp technologies or generations.
export function comparablePart(a:Item,b:Item){
 if(a.category!==b.category||a.estimates?._scan_fitment==='pending'||b.estimates?._scan_fitment==='pending')return false;
 const variant=(name:string)=>plain(name).replace(/bi[ -]?(?:ksenon|xenon)/g,'bixenon').replace(/[^a-z0-9]+/g,' ').replace(/\b(?:lijevi|desni|prednji|zadnji|original|oem)\b/g,' ').trim().split(/\s+/).sort().join(' ');
 if(variant(a.name)!==variant(b.name))return false;
 const ap=vehiclePairs(a.vehicle),bp=vehiclePairs(b.vehicle);
 if(!ap.some(x=>bp.some(y=>x.make===y.make&&x.model&&x.model===y.model)))return false;
 const av=plain(a.vehicle),bv=plain(b.vehicle);
 if(av===bv)return true;
 const years=(v:string)=>(v.match(/\b(?:19|20)\d{2}\b/g)||[]).map(Number);
 const ay=years(av),by=years(bv);
 // Matching full year ranges prevents cross-generation suggestions from broad model names.
 if(ay.length<2||by.length<2||Math.min(...ay)!==Math.min(...by)||Math.max(...ay)!==Math.max(...by))return false;
 const codes=(v:string)=>(v.match(/\b(?:[a-z]{1,2}\d{1,3}|\d[a-z])\b/g)||[]).sort().join('|');
 return codes(av)===codes(bv);
}
export function trimOutliers(values:number[]){
 if(values.length<4)return values;
 const center=median(values);
 const cleaned=values.filter(v=>v>=center/2&&v<=center*2);
 return cleaned.length>=3?cleaned:values;
}
