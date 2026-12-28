const test=require('node:test'),assert=require('node:assert/strict'),ts=require('typescript'),fs=require('node:fs');
const code=ts.transpile(fs.readFileSync('lib/fub/client.ts','utf8'),{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022});
function client(pages){
 const exports={};
 const config={apiKey:'fake',maxPages:4,baseUrl:'https://api.followupboss.com/v1'};
 const fetch=async()=>{const data=pages.shift();return Response.json(data||{},{status:data?200:400})};
 new Function('exports','require','fetch',code)(exports,id=>id==='./config'?{getConfig:()=>config}:{FubError:Error},fetch);
 return exports;
}
const page={calls:[{id:24}],_metadata:{next:'abc'}};
test('recent calls survive a page cap or failed continuation and stay marked incomplete',async()=>{
 for(const limit of [1,2]){
  const result=await client([page]).paginate('/calls?personId=12',limit,true);
  assert.equal(result.partial,true);
  assert.deepEqual(result.items,[{id:24}]);
  await assert.rejects(client([page]).paginate('/calls?personId=12',limit));
 }
 await assert.rejects(client([]).paginate('/calls?personId=12',2,true));
 const full=await client([page,{calls:[{id:23}],_metadata:{}}]).paginate('/calls?personId=12',2,true);
 assert.equal(full.items.length,2);
 assert.ok(!full.partial);
});

test('selected contact reads text history beyond page three without losing the first pages',async()=>{
 const pages=Array.from({length:5},(_,i)=>({textMessages:[{id:i}],_metadata:i===4?{}:{next:'token'+i}}));
 const result=await client(pages).contactHistoryPageSet('/textMessages?personId=125471');
 assert.deepEqual(result.items.map(row=>row.id),[0,1,2,3,4]);
 assert.ok(!result.partial);
});
test('extended contact reads retain incomplete evidence and never expand to account scope',async()=>{
 const data=Array.from({length:13},(_,i)=>({textMessages:[{id:i}],_metadata:{next:'t'+i}}));
 const api=client(data);
 assert.throws(()=>api.contactHistoryPageSet('/textMessages'));
 const result=await api.contactHistoryPageSet('/textMessages?personId=42');
 assert.equal(result.partial,true);
 assert.equal(result.items.length,12);
 assert.equal(data.length,1);
});

test('draft coverage distinguishes long history, failed continuation and missing sources',async()=>{
 const mod={};
 new Function('exports',ts.transpile(fs.readFileSync('lib/message-agent/history.ts','utf8'),{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}))(mod);
 const availability=Object.fromEntries(['calls','textMessages','appointments','notes'].map(k=>[k,{ok:true}]));
 assert.deepEqual(mod.messageHistory(availability).missing,[]);
 for(const key of Object.keys(availability)){
  const pages=Array.from({length:13},(_,i)=>({[key]:[{id:i}],_metadata:{next:'t'+i}}));
  const path='/'+key+'?personId=55';
  const capped=await client([...pages]).contactHistoryPageSet(path);
  const check=mod.messageHistory({...availability,[key]:{...capped,ok:false}});
  assert.equal(check.missing.length,0);assert.ok(check.warning);
  const failed=await client(pages.slice(0,2)).contactHistoryPageSet(path);
  assert.equal(mod.messageHistory({...availability,[key]:{...failed,ok:false}}).missing.length,1);
  assert.equal(mod.messageHistory({...availability,[key]:undefined}).missing.length,1);
 }
});
