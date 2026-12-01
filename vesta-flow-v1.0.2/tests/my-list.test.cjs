const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),ts=require('typescript');
const root=path.resolve(__dirname,'..'),resolve=Module._resolveFilename,load=Module._load;
Module._resolveFilename=function(r,p,m,o){return resolve.call(this,r.startsWith('@/')?path.join(root,r.slice(2)):r,p,m,o)};
require.extensions['.ts']=(m,f)=>m._compile(ts.transpileModule(fs.readFileSync(f,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,f);
let authenticated=true,manager=false,actor=7,owner=7,reads=[],writes=[],fail=false,page=null,receipt=null;
Module._load=function(r,p,m){
 if(r==='next/server')return {NextResponse:{json:(body,options)=>({body,status:options?.status||200})}};
 if(r==='@/lib/fub/session')return {getFubSession:()=>authenticated?{}:null,isFubManager:()=>manager,sessionUserId:()=>actor};
 if(r==='@/lib/fub/client')return {fubRequest:async url=>{reads.push(url);return {data:{id:42,assignedUserId:owner}}}};
 if(r==='@/lib/fub/config')return {shouldUseDemo:()=>false};
 if(r==='@/lib/fub/service')return {getFlowSpine:()=>{throw Error('Whole-account read forbidden')}};
 if(r==='@/lib/render/flow-ledger')return {ledger:async(url,body)=>{if(fail)throw Error('Offline');if(body){writes.push([url,body]);return receipt||{ok:true,durable:true,brokerId:7,...body}}return page||{ok:true,durable:true,brokerId:7,items:[{leadId:'42',addedAt:'2026-12-01T10:00:00Z'}]}}};
 return load.call(this,r,p,m);
};
const api=require('../app/api/flow/my-list/route.ts'),storage=require('../lib/flow/my-list.ts');
const request=(body={},broker='7',origin='https://flow.example')=>({nextUrl:new URL(`https://flow.example/api/flow/my-list${broker===null?'':`?brokerId=${broker}`}`),headers:new Headers({'content-type':'application/json',origin}),json:async()=>body});
test.beforeEach(()=>{authenticated=true;manager=false;actor=7;owner=7;reads=[];writes=[];fail=false;page=null;receipt=null});
test('unauthenticated and cross-broker requests cannot access or mutate lists',async()=>{
 authenticated=false;assert.equal((await api.GET(request())).status,401);assert.equal((await api.POST(request({leadId:'42',action:'add'}))).status,401);
 authenticated=true;assert.equal((await api.GET(request({},'8'))).status,403);assert.equal((await api.POST(request({leadId:'42',action:'remove'},'8'))).status,403);
 assert.deepEqual(reads,[]);assert.deepEqual(writes,[]);
});
test('add checks current ownership and never accepts a spoofed body broker',async()=>{
 owner=8;assert.equal((await api.POST(request({leadId:'42',action:'add',brokerId:8}))).status,403);assert.equal(writes.length,0);
 owner=7;assert.equal((await api.POST(request({leadId:'42',action:'add',brokerId:8}))).status,200);
 assert.deepEqual(reads,['/people/42','/people/42']);assert.deepEqual(writes,[['/my-list/7',{leadId:'42',action:'add'}]]);
});
test('removal is broker-scoped and works after a contact is reassigned or deleted',async()=>{
 owner=8;assert.equal((await api.POST(request({leadId:'42',action:'remove'}))).status,200);
 assert.deepEqual(reads,[]);assert.deepEqual(writes,[['/my-list/7',{leadId:'42',action:'remove'}]]);
});
test('manager selection is explicit and still checks the selected customer owner',async()=>{
 manager=true;owner=8;receipt={ok:true,durable:true,brokerId:8,leadId:'42',action:'add'};
 assert.equal((await api.POST(request({leadId:'42',action:'add'},'8'))).status,200);assert.equal(writes[0][0],'/my-list/8');
 owner=7;assert.equal((await api.POST(request({leadId:'42',action:'add'},'8'))).status,403);
});
test('invalid IDs, actions, cross-site requests and missing identity fail before storage',async()=>{
 for(const body of [{leadId:'../42',action:'add'},{leadId:'42',action:'complete'},{leadId:42,action:'add'}])assert.equal((await api.POST(request(body))).status,400);
 for(const id of ['','-1','1.5','NaN'])assert.equal((await api.GET(request({},id))).status,400);
 assert.equal((await api.POST(request({leadId:'42',action:'add'},'7','https://other.example'))).status,403);
 actor=null;assert.equal((await api.GET(request({},null))).status,400);assert.equal(writes.length,0);
});
test('storage failures and mismatched confirmations cannot report a successful save or empty list',async()=>{
 fail=true;assert.equal((await api.GET(request())).status,503);assert.equal((await api.POST(request({leadId:'42',action:'remove'}))).status,503);
 fail=false;receipt={ok:true,durable:false,brokerId:7,leadId:'42',action:'remove'};assert.equal((await api.POST(request({leadId:'42',action:'remove'}))).status,503);
 receipt={ok:true,durable:true,brokerId:8,leadId:'42',action:'remove'};await assert.rejects(storage.changeMyList(7,'42','remove'),/verified/);
});
test('list reads reject wrong broker, malformed dates, IDs and duplicate memberships',async()=>{
 const item={leadId:'42',addedAt:'2026-12-01T10:00:00Z'};
 for(const value of [{durable:false,brokerId:7,items:[]},{durable:true,brokerId:8,items:[]},{durable:true,brokerId:7,items:[{...item,addedAt:'bad'}]},{durable:true,brokerId:7,items:[{...item,leadId:'../42'}]},{durable:true,brokerId:7,items:[item,item]}]){page=value;assert.equal((await api.GET(request())).status,503)}
 page=null;assert.deepEqual((await api.GET(request())).body.items,[item]);
});
