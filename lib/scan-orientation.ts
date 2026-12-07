import {categories} from './shared';

export const orientations = ['fender_nose_left', 'fender_nose_right', 'lamp_outer_edge_left',
 'lamp_outer_edge_right', 'unknown'] as const;
type Orientation = typeof orientations[number];
type Category = typeof categories[number];

// Left and right in the result are always from the seated driver's perspective.
export function resolveScanSide(name:string, category:Category, orientation:Orientation, marking:string, view='exterior', mirrored=false) {
 const fender = /blatobran/i.test(category) || /\b(?:blatobran|krilo)\b/i.test(name);
 const headlamp = /\bfar\b/i.test(category) || /\bfar\b/i.test(name);
 if (!fender && !headlamp) return {name,category};
 if (/nosač|nosac|oblog|potkril|poklop|staklo|modul|maglen|žmigav|okvir|rešetk|rub krila|zadnj.*(?:krilo|blatobran)/i.test(name.split(/\s+(?:sa|s)\s+/i)[0]))
  return {name,category:'Ostali dijelovi' as const};
 let geometry = '';
 if(view!=='exterior'||mirrored)orientation='unknown';
 if (fender && orientation.startsWith('fender_nose_')) geometry = orientation.endsWith('_left') ? 'Lijevi' : 'Desni';
 if (headlamp && orientation.startsWith('lamp_outer_edge_')) geometry = orientation.endsWith('_left') ? 'Desni' : 'Lijevi';
 const label = !mirrored&&marking === 'LH' ? 'Lijevi' : !mirrored&&marking === 'RH' ? 'Desni' : '';
 const side = label && geometry && label !== geometry ? '' : label || geometry;
 const noun = fender ? 'blatobran' : 'far';
 const neutralName = name.replace(/\b(?:lijevi|levi|desni|lijev|lev|desan)\b/gi,'').replace(/\s+/g,' ').trim() || noun;
 const description = neutralName.charAt(0).toLowerCase() + neutralName.slice(1);
 return {name:side ? side+' '+description : neutralName.charAt(0).toUpperCase()+neutralName.slice(1),
  category:(side ? side+' '+noun : 'Ostali dijelovi') as Category};
}

export function resolveBumper(name:string,category:Category,position:string,evidence:string[],view:string){
 if(!/branik/i.test(name+' '+category))return {name,category};
 if(/nosač|nosac|vodilic|ojačan|ojacan|šin[ae]|sina|gred[ae]|rešetk|resetk|maglen|difuzor|spojler/i.test(name.split(/\s+(?:sa|s)\s+/i)[0]))return {name,category:'Ostali dijelovi' as Category};
 const known=view==='exterior'&&new Set(evidence.map(e=>e.trim().toLowerCase()).filter(Boolean)).size>=2&&['front','rear'].includes(position);
 const neutral=name.replace(/\b(?:prednji|zadnji|prednjeg|zadnjeg)\b/gi,'').replace(/\s+/g,' ').trim()||'branik';
 return {name:known?(position==='front'?'Prednji ':'Zadnji ')+neutral.charAt(0).toLowerCase()+neutral.slice(1):neutral.charAt(0).toUpperCase()+neutral.slice(1),category:known?(position==='front'?'Prednji branik':'Zadnji branik'):'Ostali dijelovi'} as {name:string,category:Category};
}
