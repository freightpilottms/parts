const assert=require('node:assert/strict'),fs=require('fs'),ts=require('typescript');
require.extensions['.ts']=(m,f)=>m._compile(ts.transpileModule(fs.readFileSync(f,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,f);
const {parseMarketResearch}=require('../lib/market-research.ts');
const {marketComparable}=require('../lib/comparable-market.ts');
const {newOfferReference,usedOfferSummary,pricedListingOffers}=require('../lib/used-offer-summary.ts');
const item={part_number:'1T0945096R',name:'Desna zadnja štopka',vehicle:'Volkswagen Touran (1T3), 2010–2015',category:'Desna zadnja štopka'};
const line='LISTING|Desna zadnja štopka|Volkswagen Touran (1T3), 2010–2015|Desna zadnja štopka|BIH|used|150|BAM|https://olx.ba/artikal/79660154|1T0945096R|Stop svjetlo 150 KM';
const candidate=s=>({groundingMetadata:{groundingChunks:[{web:{uri:'https://olx.ba/artikal/79660154',title:'olx.ba'}}],groundingSupports:[{segment:{text:s},groundingChunkIndices:[0]}]}});
assert.equal(parseMarketResearch(line,candidate(line),item,'BIH',marketComparable).length,1);
assert.equal(parseMarketResearch(line,{},item,'BIH',marketComparable).length,0);
assert.equal(parseMarketResearch(line,candidate(line),item,'EU',marketComparable).length,0);
const wrong=line.replace('Volkswagen Touran (1T3), 2010–2015','Audi A6 (4G), 2011–2014');
assert.equal(parseMarketResearch(wrong,candidate(wrong),item,'BIH',marketComparable).length,0);
const untagged=line.replace('LISTING|','');
assert.equal(parseMarketResearch(untagged,candidate(untagged),item,'BIH',marketComparable).length,1);
const profile=line.replace('/artikal/79660154','/profil/seller');
assert.equal(parseMarketResearch(profile,candidate(profile),item,'BIH',marketComparable).length,0);
const {inspectProductResponse}=require('../lib/product-page.ts');
assert.equal(inspectProductResponse('<title>Shop</title><script src="app.js"></script><body><div id="app"></div></body>','https://shop.ba/artikal/123','1T0945096R').state,'unavailable');
const {listingMatchesContext}=require('../lib/verified-offers.ts');
assert.equal(listingMatchesContext({title:'FAR Volkswagen T6 7E1941016AD'},{vehicle:'Volkswagen Transporter (T6), 2015–2019',category:'Desni far'}),true);
assert.equal(listingMatchesContext({title:'FAR Volkswagen T5 7E1941016AD'},{vehicle:'Volkswagen Transporter (T6), 2015–2019',category:'Desni far'}),false);
const offers=[{market:'EU',condition:'used',price:100,currency:'EUR',price_verified:true,link_status:'matched'},{market:'EU',condition:'new',price:1000,currency:'EUR',price_verified:true,link_status:'matched'}];
assert.equal(usedOfferSummary(offers).eu.value,100);
assert.equal(newOfferReference(offers,'EU').value,1000);
assert.equal(pricedListingOffers([{...offers[0],link_status:'not_found',price_verified:false,price_basis:'excluded'}]).length,0);
assert.equal(pricedListingOffers([{...offers[0],link_status:'blocked',price_verified:false,price_basis:'search_reference'}]).length,1);
console.log('Expanded research: citations, region, identity, new-price isolation, blocked orientation and 404 exclusion passed.');

const {selectedListingOffers}=require('../lib/used-offer-summary.ts');
const sample=Array.from({length:12},(_,i)=>({market:i<6?'BIH':'EU',condition:i%2?'used':'new',currency:i<6?'BAM':'EUR',price:100+i,url:'https://seller.example/item/'+i,price_verified:true,link_status:'matched'}));
sample.push({market:'EU',condition:'used',currency:'PLN',price:999,url:'https://seller.example/pln',price_verified:true,link_status:'matched'});
sample.push({market:'BIH',condition:'used',currency:'BAM',price:150,url:'https://olx.ba/artikal/12345678',price_verified:true,link_status:'matched'});
const selected=selectedListingOffers(sample);assert.equal(selected.length,6);assert.equal(selected.filter(o=>o.market==='EU').length,3);assert.equal(selected.filter(o=>o.market==='BIH').length,3);assert.ok(selected.every(o=>['EUR','BAM'].includes(o.currency)));assert.ok(selected.some(o=>o.url.includes('olx.ba')));for(const market of ['BIH','EU'])for(const condition of ['used','new'])assert.ok(selected.some(o=>o.market===market&&o.condition===condition));
const certainty=selectedListingOffers([...sample.filter(o=>o.market==='EU'),{market:'EU',condition:'used',currency:'EUR',price:10,url:'https://njuskalo.hr/item/1',price_verified:false,price_basis:'search_reference',link_status:'blocked'}]);assert.ok(!certainty.some(o=>o.url.includes('njuskalo')),'source preference must not outrank live evidence');

const referencePrices=[352.94,400,435.29,1100,1200].map((price,i)=>({price,currency:'EUR',market:'EU',condition:'used',originality:'unconfirmed',url:'https://seller.example/bmw/'+i,price_verified:false,price_basis:'search_reference',link_status:'blocked'}));
referencePrices.push({...referencePrices[0],url:'https://seller.example/pln-hidden',price:9000,currency:'PLN'});
const visible=selectedListingOffers(referencePrices),calculated=usedOfferSummary(referencePrices);
assert.equal(visible.length,3);assert.equal(calculated.eu.value,396.08);assert.deepEqual(calculated,usedOfferSummary(visible));
const valuationItem={estimates:{_enrichment:{updated_at:new Date().toISOString(),offers:referencePrices}}};
const valuation=require('../lib/used-value.ts');assert.equal(valuation.usedValue(valuationItem,null,0,0).value,calculated.estimate.value);assert.equal(valuation.marketFallback(valuationItem).value,calculated.estimate.value);

const archived={market:'BIH',condition:'used',currency:'BAM',price:150,url:'https://olx.ba/artikal/59052536',price_verified:true,link_status:'matched',price_eligible:false,availability:'unavailable',comparison:true};
assert.equal(usedOfferSummary([archived]).estimate,null);
const manual={...archived,user_price_reference:true};assert.equal(usedOfferSummary([manual]).estimate.value,150);
const {itemOffers}=require('../lib/used-offer-summary.ts');const manualItem={part_number:'0510',estimates:{_manual_market_offers:[manual],_enrichment:{offers:[archived],updated_at:new Date().toISOString()}}};
assert.equal(itemOffers(manualItem).length,1);assert.equal(valuation.marketFallback(manualItem).value,150);assert.equal(valuation.usedValue(manualItem,null,0,0).value,150);

assert.equal(valuation.marketFallback({...valuationItem,estimates:{_enrichment:{...valuationItem.estimates._enrichment,updated_at:'2020-01-01'}}}).value,calculated.estimate.value,'saved supported valuation does not disappear as it ages');

const liveReview=require('../lib/verified-offers.ts');
const localReference=liveReview.currentListingOffer({market:'BIH',condition:'used',price:300},{url:'https://olx.ba/artikal/43963130',title:'Far lijevi Golf 7 5G1941005D',description:'Polovan far',structuredOffers:[{price:300,priceCurrency:'BAM',itemCondition:'https://schema.org/UsedCondition',availability:'https://schema.org/OutOfStock'}]});
const cheapEU=[40,57].map((price,i)=>({price,currency:'EUR',market:'EU',condition:'used',price_basis:'search_reference',price_verified:false,link_status:'blocked',url:'https://seller.example/cheap/'+i}));
assert.equal(usedOfferSummary([localReference,...cheapEU]).bih.value,300);assert.equal(usedOfferSummary([localReference,...cheapEU]).bih.approximate,true);
const broken=liveReview.currentListingOffer({market:'BIH'}, {url:'https://olx.ba/artikal/99999999',title:'Far',description:'donji nosac ostecen',structuredOffers:[{price:100,priceCurrency:'BAM',itemCondition:'https://schema.org/UsedCondition'}]});assert.equal(selectedListingOffers([broken]).length,0);
const mirrors=[{...cheapEU[0],url:'https://rrr.lt/en/used-part/abc1234-headlight'},{...cheapEU[0],url:'https://ovoko.it/ricambi/abc1234-headlight'}];assert.equal(selectedListingOffers(mirrors).length,1,'same donor listing across country mirrors counts once');
