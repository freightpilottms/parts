const assert=require('node:assert/strict'),fs=require('fs'),ts=require('typescript');
require.extensions['.ts']=(m,f)=>m._compile(ts.transpileModule(fs.readFileSync(f,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,f);
process.env.GEMINI_API_KEY='test-only';process.env.GEMINI_MODEL='gemini-3-test';
let sent,calls=0;
global.fetch=async(_url,options)=>{calls++;sent=JSON.parse(options.body);return {ok:true,json:async()=>({candidates:[{content:{parts:[{text:JSON.stringify({matches_known_part:null,readable_oem:[],search_details:'Far; etiketa nije vidljiva.',caution:'OEM nije čitljiv.'})}]}}]})};};
const {reviewMarketPhotos}=require('../lib/photo-market-review.ts');
(async()=>{
 const item={part_number:'4G0941005',name:'Lijevi Bixenon far',vehicle:'Audi A6 (4G), 2011–2014',category:'Lijevi far',created_by:'PRIVATE_OWNER_123',price:987654.32,estimates:{private:'PRIVATE_NOTES_456'}};
 assert.equal(await reviewMarketPhotos(item,[]),null);assert.equal(calls,0);
 const result=await reviewMarketPhotos(item,[Buffer.from('photo1'),Buffer.from('photo2'),Buffer.from('photo3'),Buffer.from('photo4')]);
 const payload=JSON.stringify(sent);
 assert.ok(payload.includes(item.part_number));assert.ok(payload.includes(item.vehicle));
 for(const forbidden of ['PRIVATE_OWNER_123','987654.32','PRIVATE_NOTES_456'])assert.ok(!payload.includes(forbidden),'private field must not be sent: '+forbidden);
 assert.equal(sent.contents[0].parts.filter(p=>p.inlineData).length,3);
 assert.equal(result.matches_known_part,null,'uncertainty must not become confirmation');
 assert.deepEqual(result.readable_oem,[]);
 console.log('Photo review checks passed: no owners/asking prices/private metadata, max three photos, no-image skip and uncertain identity.');
})().catch(e=>{console.error(e);process.exitCode=1;});
