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
