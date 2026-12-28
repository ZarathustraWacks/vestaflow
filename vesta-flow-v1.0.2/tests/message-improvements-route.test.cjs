const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript'),Module=require('node:module');
require.extensions['.ts']=(m,f)=>m._compile(ts.transpileModule(fs.readFileSync(f,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,f);
let auth=true,manager=false,calls=[],durable=true;const load=Module._load;
Module._load=function(r,p,m){if(r==='next/server')return {NextResponse:{json:(body,opts)=>({body,status:opts?.status||200})}};if(r==='@/lib/fub/session')return {getFubSession:()=>auth?{fubUser:{name:'Actual Manager'}}:null,sessionUserId:()=>7,isFubManager:()=>manager};if(r==='@/lib/render/flow-ledger')return {ledger:async(path,body)=>{calls.push({path,body});return {ok:true,durable,id:body?.id,rules:[]}}};return load.call(this,r,p,m)};
const route=require('../app/api/flow/message-improvements/route.ts'),req=(query='',body={},origin='https://flow.test')=>({nextUrl:new URL('https://flow.test/api/flow/message-improvements'+query),headers:new Headers({origin}),text:async()=>JSON.stringify({id:'review',...body})});
test.beforeEach(()=>{auth=true;manager=false;calls=[];durable=true});
test('unauthenticated users get no data, brokers may read reusable rules but not customer reviews',async()=>{auth=false;assert.equal((await route.GET(req('?mode=rules'))).status,401);auth=true;assert.equal((await route.GET(req())).status,403);assert.equal((await route.POST(req())).status,403);assert.equal((await route.GET(req('?mode=rules'))).status,200);assert.equal(calls.length,1)});
test('manager reads are filtered and writes use actual actor and matching durable receipt',async()=>{manager=true;assert.equal((await route.GET(req('?brokerId=7&offset=50'))).status,200);assert.equal(calls[0].path,'/message-improvements/report?broker_id=7&offset=50');assert.equal((await route.POST(req('',{},'https://other.test'))).status,403);assert.equal((await route.POST(req('',{actorUserId:999,actorName:'Spoof'}))).status,200);assert.equal(calls.at(-1).body.actorUserId,7);assert.equal(calls.at(-1).body.actorName,'Actual Manager');durable=false;assert.equal((await route.POST(req())).status,503)});
test('prompt access is manager-only and decisions whitelist trusted fields',async()=>{
 assert.equal((await route.GET(req('?mode=tracking'))).status,403);
 assert.equal((await route.POST(req('?mode=refinement'))).status,403);
 manager=true;
 assert.equal((await route.GET(req('?mode=tracking'))).status,200);
 assert.equal(calls[0].path,'/message-improvements/tracking');
 const input={scope:'01234567890123456789',category:'tone',enabled:true,revision:0};
 await route.POST(req('?mode=refinement',{...input,actorUserId:777,instruction:'Injected'}));
 assert.equal(calls[1].path,'/message-improvements/refinement');
 assert.deepEqual(calls[1].body,{...input,actorUserId:7});
});
test('only managers can request trials and only server-scoped fields reach the service',async()=>{
 const prior=process.env.VERCEL_ENV;
 try{
  process.env.VERCEL_ENV='production';
  const q='?mode=trial',input={revision:1,scope:'01234567890123456789',request:'12345678-1234-1234-1234-123456789012',category:'tone',poll:false};
  assert.equal((await route.POST(req(q,input))).status,403);
  manager=true;
  assert.equal((await route.POST(req(q,input,'https://other.test'))).status,403);
  process.env.VERCEL_ENV='preview';
  assert.equal((await route.POST(req(q,input))).status,403);
  process.env.VERCEL_ENV='production';
  assert.equal((await route.POST(req(q,{...input,actorUserId:888,customer:'other',prompt:'unapproved'}))).status,200);
  assert.deepEqual(calls,[{path:'/message-improvements/trial',body:{...input,actorUserId:7}}]);
 }finally{if(prior===undefined)delete process.env.VERCEL_ENV;else process.env.VERCEL_ENV=prior}
});
