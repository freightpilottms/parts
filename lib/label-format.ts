// Reviewed spelling/layout changes only: never infer a missing chassis or year.
const vehicleLabels:Record<string,string>=Object.fromEntries(`
Volkswagen Transporter T6 (2015–2019)|Volkswagen Transporter (T6), 2015–2019
Volkswagen Transporter T5 (facelift) / Caravelle / Multivan (2009–2015)|Volkswagen Transporter / Caravelle / Multivan (T5, facelift), 2009–2015
Volkswagen Touran (5T1) minivan (2015–)|Volkswagen Touran (5T1), 2015–
Audi A6 / S6 (C8 / 4K) 2018–2023|Audi A6 / S6 (C8 / 4K), 2018–2023
Volkswagen Tiguan III (571) SUV (2024–)|Volkswagen Tiguan (III / 571), 2024–
Volkswagen Transporter / Multivan / Caravelle T6 (2015–2019)|Volkswagen Transporter / Caravelle / Multivan (T6), 2015–2019
Peugeot 308 II (T9) (2013–2021)|Peugeot 308 (II / T9), 2013–2021
Audi A6 C8 (4K) (2018–)|Audi A6 (C8 / 4K), 2018–
Volkswagen Transporter / Multivan T5 Facelift (sa zadnjim podiznim vratima) 2009–2015|Volkswagen Transporter / Multivan (T5, facelift), 2009–2015 · Podizna zadnja vrata
Renault Trafic III (2014–)|Renault Trafic (III), 2014–
Škoda Karoq (SUV) 2017–2022|Škoda Karoq, 2017–2022
Seat Alhambra II (710, 711) 2010–|Seat Alhambra (II / 710 / 711), 2010–
Škoda Octavia IV (2019–2024)|Škoda Octavia (IV), 2019–2024
Škoda Octavia III Facelift (5E) (2017–2020)|Škoda Octavia (III / 5E, facelift), 2017–2020
Škoda Superb III (3V / B8 Facelift) 2019–2024|Škoda Superb (III / 3V / B8, facelift), 2019–2024
Škoda Enyaq iV (SUV) 2020+|Škoda Enyaq iV, 2020–
Volkswagen ID.4 (E21) / ID.5 (2020–)|Volkswagen ID.4 (E21) / ID.5, 2020–
Audi Q3 (8U / Facelift) SUV 2014–2018|Audi Q3 (8U, facelift), 2014–2018
Volkswagen Arteon (2017–2023)|Volkswagen Arteon, 2017–2023
Volkswagen Golf VII (2017–2020)|Volkswagen Golf (VII), 2017–2020
Audi Q6 e-tron / SQ6 e-tron (SUV, 2024–)|Audi Q6 e-tron / SQ6 e-tron, 2024–
Volkswagen Transporter / Multivan T6 (2015–2019)|Volkswagen Transporter / Multivan (T6), 2015–2019
Volkswagen Caddy V (MPV / Cargo) 2020-|Volkswagen Caddy (V), 2020– · MPV / Cargo
Audi A4 / S4 (B8) Limuzina / Avant (2008–2011)|Audi A4 / S4 (B8), 2008–2011 · Limuzina / Avant
Volkswagen Transporter / Caravelle / Multivan T6 (2015–2019)|Volkswagen Transporter / Caravelle / Multivan (T6), 2015–2019
Volkswagen Tiguan II (AD1/AX1, SUV, 2020–danas)|Volkswagen Tiguan (II / AD1 / AX1), 2020–
Audi A6 / S6 / Allroad (C7 / 4G Facelift) 2014–2018|Audi A6 / S6 / Allroad (C7 / 4G, facelift), 2014–2018
Audi A6 4G 2011–2014|Audi A6 (4G), 2011–2014
Audi A6 4G (2011–2014)|Audi A6 (4G), 2011–2014
Audi A7 / S7 / RS7 Sportback (4G / 4G8 facelift) 2014–2018|Audi A7 / S7 / RS7 (4G / 4G8, facelift), 2014–2018 · Sportback
Škoda Octavia IV facelift (2024–)|Škoda Octavia (IV, facelift), 2024–
Ford Transit Courier / Tourneo Courier (2014–)|Ford Transit Courier / Tourneo Courier, 2014–
Audi A3 / S3 / RS3 Sportback / Limousine (8Y) 2020–2025|Audi A3 / S3 / RS3 (8Y), 2020–2025 · Sportback / Limuzina
Volkswagen ID.4 / ID.5 (2020–)|Volkswagen ID.4 / ID.5, 2020–
Audi A4 / S4 (B8 / 8K) (2007–2011)|Audi A4 / S4 (B8 / 8K), 2007–2011
Audi Q5 (FY) SUV 2016–2020|Audi Q5 (FY), 2016–2020
Audi Q4 e-tron (SUV / Sportback) 2021-2025|Audi Q4 e-tron, 2021–2025 · SUV / Sportback
Citroën C4 Picasso II / Grand C4 Picasso II (monovolumen, 2013–2016)|Citroën C4 Picasso (II) / Grand C4 Picasso (II), 2013–2016
BMW X3 (G01) / X4 (G02) (2017–2021)|BMW X3 (G01) / X4 (G02), 2017–2021
Volkswagen T6 Multivan (2015–2019)|Volkswagen Multivan (T6), 2015–2019
BMW X3 (G01) SUV (2017–2021)|BMW X3 (G01), 2017–2021
Volkswagen Passat B8 Sedan / Limuzina (2014–2019)|Volkswagen Passat (B8), 2014–2019 · Limuzina
Mercedes-Benz GLC SUV (X253) 2015–2019|Mercedes-Benz GLC (X253), 2015–2019
Mercedes-Benz E-Klasa (W211) sedan (2002–2006)|Mercedes-Benz E-klasa (W211), 2002–2006 · Limuzina
Mercedes-Benz GLC SUV (X253) (2015–2019)|Mercedes-Benz GLC (X253), 2015–2019
BMW X1 (U11) SUV (2022–)|BMW X1 (U11), 2022–
Volkswagen Touran (1T3) 2010–2015|Volkswagen Touran (1T3), 2010–2015
`.trim().split('\n').map(line=>line.split('|')));

export function formatPartName(name:string,category:string){
 const original=name.trim().replace(/\s+/g,' '),fold=original.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
 // Never turn a component/repair kit into a complete lamp.
 if(/nosac|modul|balast|staklo|poklop|kucist|sijalic|leca|socivo|projektor|set|\bpar\b|ostec|neisprav|maglenk/.test(fold))return original;
 const lamp=/^(Lijevi|Desni) far$/.test(category),tail=/^(Lijeva|Desna) zadnja štopka$/.test(category);
 if(!lamp&&!tail)return original.charAt(0).toUpperCase()+original.slice(1);
 const remaining=fold.replace(/bi[ -]?(?:ksenon|xenon)(?:ski)?|ksenonski|xenon|ksenon|matrix|matriks|led|halogeni?|adaptivni?|laser|h[ -]?7|lijev[ai]|desn[ai]|prednj[ai]|zadnj[ai]|vanjska|unutrasnja|blatobran|stopka|far|mazda 5/g,'').replace(/[^a-z]/g,'');
 if(remaining)return original.charAt(0).toUpperCase()+original.slice(1);
 const side=category.split(' ')[0];
 const technology=/matrix|matriks/.test(fold)?('Matrix'+(/\bled\b/.test(fold)?' LED':'')):/bi[ -]?(?:ksenon|xenon)/.test(fold)?'Bixenon'+(/\bled\b/.test(fold)?' / LED':''):/\b(?:xenon|ksenon)/.test(fold)?'Xenon':/\bled\b/.test(fold)?'LED':/halogen/.test(fold)?'halogeni':'';
 const extras=[/adaptiv/.test(fold)?'adaptivni':'',/\bh[ -]?7\b/.test(fold)?'H7':'',/laser/.test(fold)?'Laser':''].filter(Boolean);
 return [side,technology,...extras,tail&&!technology?'zadnja':'',lamp?'far':'štopka'].filter(Boolean).join(' ');
}
export function formatVehicleLabel(vehicle:string){
 const value=vehicle.trim().replace(/\s+/g,' ');
 if(vehicleLabels[value])return vehicleLabels[value];
 // For new spellings only normalize an unambiguous trailing year range.
 return value.replace(/\s*\(?((?:19|20)\d{2})\s*[-–+]\s*((?:19|20)\d{2}|danas)?\)?$/i,(_,from,to)=>`, ${from}–${to&&to!=='danas'?to:''}`).replace(/,\s*,/g,',');
}
export function formatItemLabels(item:{name:string,vehicle:string,category:string}){
 // This legacy row stored the already-known model in the part name.
 const vehicle=/^2005[-–]2010$/.test(item.vehicle)&&/^Lijevi far Mazda 5$/i.test(item.name)?'Mazda 5, 2005–2010':formatVehicleLabel(item.vehicle);
 return {name:formatPartName(item.name,item.category),vehicle};
}
