import {normalize} from './shared';
import {vehiclePairs} from './vehicle-filters';
export const IMAGE_POLICY='exact-product-v1';
export function safeReferenceUrl(value:unknown){
 if(typeof value!=='string'||!value.trim())return '';
 try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!/(?:page[-_]header|banner|placeholder|no[-_]image|favicon|logo|\/undefined(?:\/|$)|\/null(?:\/|$))/i.test(u.pathname)?u.href:'';}catch{return '';}
}
const fold=(s:string)=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
export function referenceMatchesItem(ref:any,item:any){
 if(!safeReferenceUrl(ref.url)||!safeReferenceUrl(ref.source)||normalize(ref.number||'')!==normalize(item.part_number||''))return false;
 const title=fold(ref.title||''),category=fold(item.category||'');
 if(/engine|motor|banner|logo|bracket|holder|module|ballast|nosac|modul|balast|repair kit|reparatur/i.test(title))return false;
 const type=/stopka/.test(category)?/tail.?light|rear.?light|rear.?lamp|ruckleucht|heckleucht|stopka|lampa tyl|zadn.*(?:svet|lamp)|feu arriere/:/far/.test(category)?/head.?light|head.?lamp|scheinwerfer|reflektor|predn.*(?:svet|lamp)|lampa prz|\bfar\b|\bphare\b/:/blatobran/.test(category)?/fender|wing|kotflugel|blatobran|blatnik|aile/:/branik/.test(category)?/bumper|stossfanger|stossstange|branik|zderzak|pare.?choc/:null;
 if(!type||!type.test(title))return false;
 const left=/\bleft\b|\blh\b|\blinks\b|\blew[ay]\b|lijev|gauche/.test(title),right=/\bright\b|\brh\b|\brechts\b|\bpraw[ay]\b|desn|droit/.test(title);
 if(category.includes('lijev')&&right||category.includes('desn')&&left)return false;
 if(category.includes('prednji')&&/\brear\b|\bhinten\b|zadnj|\btyln/.test(title))return false;
 if(category.includes('zadnji')&&/\bfront\b|\bvorne\b|prednj|\bprzedn/.test(title))return false;
 if(item.vehicle){
  const wanted=vehiclePairs(item.vehicle),offered=vehiclePairs((ref.title||'')+' '+(ref.description||''));
  if(wanted.length&&!wanted.some(a=>a.model&&offered.some(b=>a.make===b.make&&a.model===b.model)))return false;
 }
 return true;
}
