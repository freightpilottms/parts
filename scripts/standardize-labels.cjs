const fs=require('fs'),ts=require('typescript');require.extensions['.ts']=(m,f)=>m._compile(ts.transpileModule(fs.readFileSync(f,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,f);
const {formatItemLabels}=require('../lib/label-format.ts');
(async()=>{const {pool}=await import('../lib/storage.mjs');const client=await pool.connect();try{
 await client.query('BEGIN');const rows=(await client.query('SELECT id,name,vehicle,category FROM parts_app.items ORDER BY created_at FOR UPDATE')).rows;let changed=0;
 for(const item of rows){const labels=formatItemLabels(item);if(JSON.stringify(formatItemLabels({...item,...labels}))!==JSON.stringify(labels))throw Error('Non-idempotent label: '+item.vehicle);if(labels.name===item.name&&labels.vehicle===item.vehicle)continue;changed++;
 if(process.argv.includes('--apply'))await client.query("UPDATE parts_app.items SET name=$2,vehicle=$3,estimates=estimates || jsonb_build_object('_label_history',COALESCE(estimates->'_label_history','[]'::jsonb)||$4::jsonb) WHERE id=$1",[item.id,labels.name,labels.vehicle,JSON.stringify([{at:new Date().toISOString(),reason:'standardize_labels',previous:{name:item.name,vehicle:item.vehicle},current:labels}])]);
 else console.log(JSON.stringify({previous:{name:item.name,vehicle:item.vehicle},current:labels}));
 }
 await client.query(process.argv.includes('--apply')?'COMMIT':'ROLLBACK');console.log(JSON.stringify({changed,applied:process.argv.includes('--apply')}));
 }catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();await pool.end();}})().catch(e=>{console.error(e.message);process.exitCode=1});
