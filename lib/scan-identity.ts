import {db} from './db';
import {normalize} from './shared';
import {vehiclePairs} from './vehicle-filters';

type Reading={name?:string,category:string,vehicle:string,markings:{kind:string,value:string}[],visual?:{models:string[]}};
export function sameScanVehicle(a:string,b:string){
 const left=vehiclePairs(a),right=vehiclePairs(b);
 if(!left.some(x=>right.some(y=>x.make===y.make&&x.model&&x.model===y.model)))return false;
 const codes=(v:string):string[]=>(v.toUpperCase().match(/\b(?:[BCEFGWT]\d{1,3}|\d[A-Z]|MK\d|VII|VIII|VI|IV)\b/g)||[]);
 const years=(v:string)=>(v.match(/\b(?:19|20)\d{2}\b/g)||[]).map(Number);
 const ay=years(a),by=years(b);
 if(ay.length&&by.length&&(Math.max(...ay)<Math.min(...by)||Math.max(...by)<Math.min(...ay)))return false;
 const aliases:Record<string,string>=left.some(p=>p.make==='Audi'&&p.model==='A6')?{'4G':'C7','4F':'C6','4K':'C8'}:{};
 const ac=codes(a).map(c=>aliases[c]||c),bc=codes(b).map(c=>aliases[c]||c);
 return !ac.length||!bc.length||ac.every(c=>bc.includes(c));
}
const lampTechnology=(name='')=>{
 const text=name.toLowerCase();
 if(/matrix|matriks/.test(text))return 'matrix';
 if(/bi[ -]?(?:xenon|ksenon)/.test(text))return 'bixenon';
 if(/xenon|ksenon/.test(text))return 'xenon';
 if(/halogen|\bh[147]\b/.test(text))return 'halogen';
 if(/\bled\b/.test(text))return 'led';
 return '';
};
// Suggestions retain their existing identity; they never prove the identity of a new photo.
export async function knownScanCandidates(reading:Reading){
 const numbers=[...new Set(reading.markings.filter(m=>m.kind==='OEM').map(m=>normalize(m.value)))];
 const rows=(await db.query(`SELECT DISTINCT ON (normalized,vehicle,category) part_number,normalized,name,vehicle,category
  FROM parts_app.items WHERE normalized NOT LIKE 'INT%' AND length(normalized)>=6
  AND COALESCE(estimates->>'_scan_fitment','')<>'pending'
  AND (CASE WHEN cardinality($1::text[])>0 THEN normalized=ANY($1::text[]) ELSE category=$2 END)
  ORDER BY normalized,vehicle,category,created_at DESC LIMIT 200`,[numbers,reading.category])).rows;
 const cached=(await db.query("SELECT data FROM parts_app.lookup_cache WHERE normalized LIKE 'scan-fitment-v1:%' AND expires>now() AND data->>'verified'='true' AND (data->>'category'=$1 OR data->>'part_number'=ANY($2::text[])) LIMIT 100",[reading.category,numbers])).rows.map(row=>({...row.data,normalized:normalize(row.data.part_number||''),origin:'catalogue'}));
 const vehicles=(reading.vehicle?[reading.vehicle]:reading.visual?.models||[]).filter(Boolean);
 return [...rows.map(row=>({...row,origin:'inventory'})),...cached].filter((row,index,all)=>all.findIndex(r=>r.normalized===row.normalized&&r.vehicle===row.vehicle&&r.category===row.category)===index).filter(row=>numbers.length?numbers.includes(row.normalized):reading.category!=='Ostali dijelovi'&&vehicles.some(v=>sameScanVehicle(v,row.vehicle)))
  .filter(row=>/^[a-z\d -]+$/i.test(row.part_number)&&/\d{3}/.test(row.normalized))
  .slice(0,5).map(row=>({part_number:row.part_number,name:row.name,vehicle:row.vehicle,category:row.category,
   origin:row.origin,exact_number:numbers.includes(row.normalized),conflict:(reading.category!=='Ostali dijelovi'&&row.category!==reading.category)||Boolean(lampTechnology(reading.name)&&lampTechnology(row.name)&&lampTechnology(reading.name)!==lampTechnology(row.name))}));
}
