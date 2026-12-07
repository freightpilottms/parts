import {marketAmount} from './market-display';
import {offerLink} from './offer-links';

export function itemOffers(item:Record<string,any>){
 const estimates=item.estimates||{};
 const all=[...(estimates._enrichment?.offers||[]),...(estimates._comparables?.offers||[]),...['EU_used','BIH_used','EU_new','BIH_new'].flatMap(key=>estimates[key]?.offers||[])];
 return all.map(offer=>({...offer,link:offerLink(offer,item.sources||[])})).filter((offer,index,rows)=>offer.link.url&&rows.findIndex(o=>o.link.url===offer.link.url&&o.condition===offer.condition&&o.market===offer.market)===index);
}

// Listing targets chosen by the owner; these are not completed-sale averages.
// Normalize currency before ranking, and never let new/aftermarket offers enter.
export function usedOfferSummary(offers:Record<string,any>[]){
 const used=offers.filter(o=>o.condition==='used'&&o.originality!=='aftermarket');
 const values=(market:string)=>used.filter(o=>o.market===market).map(o=>marketAmount(Number(o.price),o.currency,market,o.eur_rate)).filter((v):v is number=>v!==null&&Number.isFinite(v)&&v>0).sort((a,b)=>b-a);
 const euValues=values('EU'),bihValues=values('BIH'),top=euValues.slice(0,3);
 const round=(v:number)=>Math.round(v*100)/100;
 const eu=top.length?{value:round(top.reduce((a,b)=>a+b,0)/top.length),count:top.length}:null;
 const bih=bihValues.length?{value:round(bihValues[0]),count:bihValues.length,approximate:false}:euValues.length?{value:round(euValues[0]*1.95583),count:euValues.length,approximate:true}:null;
 const estimate=bih?{value:bih.value,reason:bih.approximate?'Okvirna procjena prema EU ponudama polovnih dijelova.':'Najviša pronađena BiH ponuda polovnog dijela.'}:null;
 return {eu,bih,estimate};
}
