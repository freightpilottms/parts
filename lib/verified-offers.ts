import {loadProductPage,inspectListingPage} from './product-page';
import {normalize} from './shared';
import {offerLink} from './offer-links';
import {conditionFrom,listingOriginality} from './oem-pricing';
import {vehiclePairs} from './vehicle-filters';

export function listingMatchesContext(page:any,item:any){
 if(!item)return true;
 const fold=(s:string)=>String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
 const title=fold(page.title),category=fold(item.category);
 if(category.includes('lijev')&&/\bright\b|\brechts\b|\bdesn\w*|\bdroit\w*|\bpraw\w*/.test(title))return false;
 if(category.includes('desn')&&/\bleft\b|\blinks\b|\blijev\w*|\bgauche\b|\blew[ay]\b/.test(title))return false;
 if(category.includes('stopka')&&/head.?light|head.?lamp|scheinwerfer|\bfar\b|\bphare\b/.test(title))return false;
 if(category.includes('far')&&/tail.?light|rear.?light|rear.?lamp|ruckleucht|stopka|stop (?:svjetlo|lampa)/.test(title))return false;
 const generic=/^(rear|front|left|right|headlight|headlamp|bumper|tail|light|lamp|far|stop|svjetlo|lampa|scheinwerfer|ruckleuchte|feu|phare|led|xenon|bixenon|matrix|halogen|original|genuine|oem|desni|lijevi|zadnji|prednji)$/i;
 const wanted=vehiclePairs(item.vehicle||''),offered=vehiclePairs(page.title||'').filter(p=>!generic.test(p.model));
 return !wanted.length||!offered.length||wanted.some(a=>offered.some(b=>a.make===b.make&&(!a.model||!b.model||a.model===b.model||(/^[a-z]{1,3}\d{1,3}$/i.test(b.model)&&new RegExp('\\b'+b.model+'\\b','i').test(item.vehicle||'')))));
}

export function currentListingOffer(offer:any,page:any){
 if(!page)return null;
 const description=page.title+' '+page.description;
 const excluded=/damaged|broken|refurb|repair|defekt|oštećen|ostecen|bundle|sold as a pair|housing only|bare housing|lens only|nur gehäuse|samo kućište|samo kuciste/i.test(description)||listingOriginality('',description)==='aftermarket';
 const raw=page.structuredOffers||[];
 const valid=raw.filter((o:any)=>!Array.isArray(o.offers)&&!String(o['@type']).includes('AggregateOffer')&&
  Number(o.price)>0&&Number(o.price)<10000000&&
  ['EUR','BAM','CZK','PLN','GBP','CHF','SEK','DKK'].includes(o.priceCurrency));
 // Do not choose the cheapest variant or a related product's price.
 if(valid.length!==1||raw.length!==1)return null;
 const price=valid[0],condition=conditionFrom(price.itemCondition||description);
 if(!condition)return null;
 const unavailable=/outofstock|discontinued|soldout/i.test(price.availability||'');
 const originality=listingOriginality('',description);
 return {...offer,url:page.url,price:Number(price.price),currency:price.priceCurrency,condition,
  originality,verified_original_oem:originality==='original',verification:'product_page',
  price_verified:true,price_basis:'live_listing',price_check_reason:null,price_checked_at:new Date().toISOString(),
  link_status:'matched',listing_title:page.title,price_eligible:!excluded,exclusion_reason:excluded?'condition_or_component':null,listing_description:page.description,availability:unavailable?'unavailable':/instock/i.test(price.availability||'')?'available':'unknown',
  ...(Number(price.price)!==offer.price||price.priceCurrency!==offer.currency?{previous_quoted_price:offer.price,previous_quoted_currency:offer.currency}:{}),
  price_quote:String(price.price)+' '+price.priceCurrency};
}
export function listingComparableWithoutOem(page:any,item:any){
 if(!item||!listingMatchesContext(page,item))return false;
 const fold=(s:string)=>String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
 const title=fold(page.title),category=fold(item.category);
 const wanted=vehiclePairs(item.vehicle||''),offered=vehiclePairs(page.title||'');
 if(!wanted.some(a=>a.model&&offered.some(b=>a.make===b.make&&a.model===b.model)))return false;
 const years=(s:string)=>s.match(/\b(?:19|20)\d{2}\b/g)||[];
 const a=years(item.vehicle||''),b=years(page.title||'');
 if(a.length!==2||b.length!==2||a.join('|')!==b.join('|'))return false;
 const type=category.includes('far')?/\bfar\b|head.?light|head.?lamp|scheinwerfer/:category.includes('stopka')?/stopka|stop (?:svjetlo|lampa)|tail.?light|rear.?lamp/:category.includes('blatobran')?/blatobran|fender|wing/:category.includes('branik')?/branik|bumper/:null;
 if(!type?.test(title))return false;
 if(category.includes('lijev')&&!/\blijev\w*|\bleft\b|\blinks\b/.test(title))return false;
 if(category.includes('desn')&&!/\bdesn\w*|\bright\b|\brechts\b/.test(title))return false;
 if(category.includes('prednji')&&!/prednj|\bfront\b/.test(title))return false;
 if(category.includes('zadnji')&&!/zadnj|\brear\b/.test(title))return false;
 const technology=(s:string)=>fold(s).replace(/bi[ -]?(?:xenon|ksenon)/g,'bixenon').match(/matrix|bixenon|xenon|ksenon|halogen|\bled\b/)?.[0]||'';
 return technology(item.name||'')===technology(page.title||'');
}
export async function verifyListingOffers(offers:any[],number:string,sources:any[]=[],item?:any){
 const unique=offers.filter((o,i)=>offers.findIndex(x=>offerLink(x,sources).url===offerLink(o,sources).url)===i);
 const verified:any[]=[],unverified:any[]=[];
 // Bound requests to sellers; each row is checked against its own URL.
 for(let offset=0;offset<unique.length;offset+=3){
  const batch=await Promise.all(unique.slice(offset,offset+3).map(async offer=>{
   const link=offerLink(offer,sources);let page=null,state='unavailable';
   const descriptive=Boolean(item&&number&&(normalize(number).length<6||number.startsWith('INT-')));
   const lookupNumber=descriptive?'':number;
   try{if(typeof inspectListingPage==='function'){const inspected=await inspectListingPage(link.url,lookupNumber);page=inspected.page;state=inspected.state;}else{page=await loadProductPage(link.url,lookupNumber,!!lookupNumber);state=page?'matched':'unavailable';}}catch{}
   if(page&&descriptive&&!listingComparableWithoutOem(page,item)){page=null;state='mismatch';}
   if(page&&!listingMatchesContext(page,item)){page=null;state='mismatch';}
   let direct=currentListingOffer(offer,page);
   if(direct&&descriptive)direct={...direct,comparison:true,fitment_confirmed:false,verified_original_oem:false};
   const reference=(['unavailable','blocked'].includes(state)||(state==='matched'&&!page?.structuredOffers?.length&&!/sold out|out of stock|rasprodan|nedostup|damaged|broken|aftermarket/i.test((page?.title||'')+' '+(page?.description||''))))?searchPriceReference(offer,number,sources):null;
   return {offer,result:direct||(reference?{...reference,link_status:state}:null),state};
  }));
  for(const {offer,result,state} of batch)if(result)verified.push(result);else unverified.push({...offer,link_status:state,price_basis:'excluded',price_verified:false,price_check_reason:['unavailable','blocked'].includes(state)?'insufficient_evidence':state==='not_found'?'not_found':state==='mismatch'?'identity_mismatch':'listing_conflict',price_checked_at:new Date().toISOString()});
 }
 return {verified:verified.filter((o,i,all)=>all.findIndex(x=>x.url===o.url)===i),unverified};
}

// A cited search result can support an estimate, never a claim of a live verified price.
export function searchPriceReference(offer:any,number:string,sources:any[]=[]){
 if(['not_found','identity_mismatch','listing_conflict','reported_mismatch'].includes(offer.price_check_reason))return null;
 const link=offerLink(offer,sources);let url:URL;try{url=new URL(link.url);}catch{return null;}
 if(url.protocol!=='https:'||url.pathname==='/'||/\/search|\/pretraga|\/kategorija|grounding-api-redirect/i.test(url.href))return null;
 if(!(Number(offer.price)>0)||offer.originality==='aftermarket')return null;
 const evidence=String(offer.evidence_quote||'');
 const grounded=offer.grounded_row===true&&evidence.startsWith('OFFER|')&&normalize(evidence.split('|')[1]||'')===normalize(number);
 const comparable=offer.comparison===true&&offer.verification==='grounded_comparable'&&evidence.startsWith('SIMILAR|');
 if(!offer.price_quote&&!comparable)return null;
 const researched=offer.grounded_market===true&&evidence.startsWith('LISTING|')&&(offer.comparison===true||(normalize(number).length>=6&&normalize(offer.matched_number||'')===normalize(number)));
 const previousPage=offer.verification==='product_page'&&!!offer.price_checked_at;
 if(number&&(normalize(number).length<6||number.startsWith('INT-'))&&!offer.comparison)return null;
 if(!grounded&&!comparable&&!previousPage&&!researched)return null;
 if(/damaged|broken|aftermarket/i.test(evidence))return null;
 const unavailable=/sold out|out of stock|rasprodan|nedostup/i.test(evidence);
 // If a VAG OEM is explicitly present in the URL, it must include the same suffix.
 const normalized=normalize(number);let path=url.pathname.toUpperCase();try{path=decodeURIComponent(path);}catch{return null;}
 if(/^[0-9][A-Z0-9]{2}[0-9]{6}/.test(normalized)){
  const base=normalized.slice(0,9),pattern=new RegExp(base.split('').join('[ -]*')+'[A-Z0-9]*','g');
  const stated=path.match(pattern)||[];if(stated.some(n=>normalize(n)!==normalized))return null;
 }
 return {...offer,...(unavailable?{availability:'unavailable',price_eligible:false}:{}),url:link.url,price_verified:false,verified_original_oem:false,price_basis:'search_reference',price_check_reason:'page_unavailable',price_checked_at:new Date().toISOString()};
}
