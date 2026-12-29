const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript'),Module=require('node:module');
require.extensions['.ts']=(m,f)=>m._compile(ts.transpileModule(fs.readFileSync(f,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,f);
let signed=true,manager=false,allowed=true,blocked=null,calls=[];const load=Module._load;
Module._load=function(r,p,m){if(r==='@/lib/flow/contact-access')return {canReadContact:async(id,owner,broker)=>Number(owner)===broker};if(r==='@/lib/fub/session')return {getFubSession:()=>signed?{}:null,sessionUserId:()=>7,isFubManager:()=>manager};if(r==='@/app/api/leads/[id]/route')return {GET:async()=>allowed?Response.json({mode:'live',lead:{id:42,raw:{}},availability:Object.fromEntries(['notes','calls','textMessages','appointments'].map(k=>[k,{ok:true}]))}):Response.json({}, {status:403})};if(r==='@/lib/fub/client')return {fubRequest:async()=>({data:{id:42,assignedUserId:allowed?7:8}})};if(r==='@/lib/appointment/engine')return {contextFor:()=>({}),messagePlan:c=>({focus:c.pathId,goal:c.outcomeId}),preparationGate:()=>blocked};if(r==='@/lib/appointment/priority')return {messagingEligible:()=>true};if(r==='@/lib/message-agent/proxy')return {json:(v,s=200)=>Response.json(v,{status:s}),input:async r=>r.json(),messageService:async(path,body)=>{calls.push({path,body});return Response.json({ok:true,personId:'42'})}};return load.call(this,r,p,m)};
const route=require('../app/api/message-agent/route.ts');function req(body={},origin='https://flow.test'){return {nextUrl:new URL('https://flow.test/api/message-agent?id=12345678-1234-1234-1234-123456789012&personId=42'),headers:new Headers({origin}),json:async()=>({personId:'42',channel:'sms',actor:'fub:999',manager:true,...body})}}
test.beforeEach(()=>{signed=true;manager=false;allowed=true;blocked=null;calls=[]});
test('auth, CSRF, current ownership and channel policy run before paid generation',async()=>{signed=false;assert.equal((await route.POST(req())).status,401);signed=true;assert.equal((await route.POST(req({},'https://evil.test'))).status,403);allowed=false;assert.equal((await route.POST(req())).status,403);allowed=true;blocked='Stopped';assert.equal((await route.POST(req())).status,409);assert.equal(calls.length,0)});
test('trusted session replaces spoofed actor and read access is checked again',async()=>{assert.equal((await route.POST(req())).status,200);assert.equal(calls[0].body.actor,'fub:7');assert.equal(calls[0].body.manager,false);allowed=false;assert.equal((await route.GET(req())).status,403);assert.equal(calls.length,1)});
test('broker choices reach the plan without overriding a recorded restriction',async()=>{
 const res=await route.POST(req({pathId:'seller',outcomeId:'reply',choices:{condition:'Wait until June',conditionCleared:false}}));
 assert.equal(res.status,200);const p=calls[0].body.policy;
 assert.deepEqual(p.plan,{focus:'seller',goal:'reply'});assert.equal(p.condition,'Wait until June');assert.equal(p.briefing.version,1);
 assert.deepEqual(p.selectedApproach,{pathId:'seller',outcomeId:'reply'});
 assert.ok(!('choices' in calls[0].body));
});
test('tracking uses the server namespace only',async()=>{
 const prior=process.env.VESTA_FLOW_LEDGER_NAMESPACE,environment=process.env.VERCEL_ENV;
 try{
  process.env.VERCEL_ENV='production';
  process.env.VESTA_FLOW_LEDGER_NAMESPACE='server_space';
  await route.POST(req({flowSpace:'spoof'}));
  assert.equal(calls[0].body.policy.flowSpace,'server_space');
  process.env.VERCEL_ENV='preview';
  await route.POST(req({flowSpace:'spoof'}));
  assert.equal(calls[1].body.policy.flowSpace,undefined);
 }finally{
  if(environment===undefined)delete process.env.VERCEL_ENV;else process.env.VERCEL_ENV=environment;
  if(prior===undefined)delete process.env.VESTA_FLOW_LEDGER_NAMESPACE;else process.env.VESTA_FLOW_LEDGER_NAMESPACE=prior}
});
