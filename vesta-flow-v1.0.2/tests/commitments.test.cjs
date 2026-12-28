const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript'),Module=require('node:module');
require.extensions['.ts']=(m,f)=>m._compile(ts.transpileModule(fs.readFileSync(f,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,f);
let manager=false,actor=7,writes=[];const load=Module._load;
Module._load=function(r,p,m){
 if(r==='next/server')return {NextResponse:{json:(body,opts)=>({body,status:opts?.status||200})}};
 if(r==='@/lib/fub/session')return {getFubSession:()=>actor?{}:null,sessionUserId:()=>actor,isFubManager:()=>manager};
 if(r==='@/lib/operational-eligibility')return {isOperationalLead:l=>l.id!=='3'};
 if(r==='@/lib/fub/service')return {getFlowSpine:async()=>({mode:'live',people:{items:['1','2','3'].map(id=>({id,name:'Sample',assignedUserId:id==='2'?8:7}))}})};
 if(r==='@/lib/render/flow-ledger')return {ledger:async(path,body)=>{if(body){writes.push(body);return {durable:true}}return {items:['1','2','3'].map(person=>({person,source:'textMessages:'+person,body:'I will check.'}))}}};
 return load.call(this,r,p,m)
};
const route=require('../app/api/flow/commitments/route.ts');
const req=(id=7,person='1',origin='https://flow.test')=>({nextUrl:new URL('https://flow.test/api/flow/commitments?brokerId='+id),headers:new Headers({origin}),json:async()=>({person,source:'textMessages:'+person,decision:'fulfilled'})});
test('commitments are scoped to live operational contacts, actor and origin',async()=>{
 assert.deepEqual((await route.GET(req())).body.items.map(i=>i.person),['1']);
 assert.equal((await route.GET(req(8))).status,403);
 assert.equal((await route.POST(req(7,'2'))).status,409);
 assert.equal((await route.POST(req(7,'1','https://other.test'))).status,403);
 manager=true;
 assert.equal((await route.GET(req(8))).body.canClose,false);
 assert.equal((await route.POST(req(8,'2'))).status,403);
 assert.equal((await route.POST(req())).status,200);
 assert.equal(writes.length,1);
 actor=null;
 assert.equal((await route.GET(req())).status,401);
});
