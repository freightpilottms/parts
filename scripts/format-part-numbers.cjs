const fs=require('fs'),ts=require('typescript');
require.extensions['.ts']=(m,f)=>m._compile(ts.transpileModule(fs.readFileSync(f,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,f);
const {formatPartNumber,normalize}=require('../lib/shared.ts');
(async()=>{const {pool}=await import('../lib/storage.mjs');const c=await pool.connect();try{
 await c.query('BEGIN');let changed=0;
 for(const row of (await c.query('SELECT id,part_number FROM parts_app.items FOR UPDATE')).rows){
  const next=formatPartNumber(row.part_number);if(next===row.part_number)continue;
  if(normalize(next)!==normalize(row.part_number))throw Error('Identity changed');
  changed++;
  if(process.argv.includes('--apply'))await c.query("UPDATE parts_app.items SET part_number=$2,estimates=estimates || jsonb_build_object('_number_format_history',COALESCE(estimates->'_number_format_history','[]'::jsonb)||$3::jsonb) WHERE id=$1",[row.id,next,JSON.stringify([{previous:row.part_number,current:next,at:new Date().toISOString()}])]);
 }
 await c.query(process.argv.includes('--apply')?'COMMIT':'ROLLBACK');console.log(JSON.stringify({changed,applied:process.argv.includes('--apply')}));
}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();await pool.end();}})().catch(e=>{console.error(e.message);process.exitCode=1;});
