const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),ts=require('typescript');
const root=path.resolve(__dirname,'..'),resolve=Module._resolveFilename;Module._resolveFilename=function(r,p,m,o){return resolve.call(this,r.startsWith('@/')?path.join(root,r.slice(2)):r,p,m,o)};
require.extensions['.ts']=(m,f)=>m._compile(ts.transpileModule(fs.readFileSync(f,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,f);
const {hotList,isHotStage,overdueHotAction}=require('../lib/flow/hot-list.ts');
const {buildFlowQueue}=require('../lib/flow/engine.ts');
const lead=(id,stage)=>({id,stage,name:id,assignedUserId:7,leadLane:'buyer',tags:[],decision:{urgency:'Today',label:'Call'},governanceScore:65,decisionSnapshotId:id});
test('only the seven stages and their CRM aliases qualify',()=>{
 for(const s of ['Appointment Set','Met with Customer','Appointment Met','Showing Homes','Listing Agreement','Listing Agreements','Submitting Offers','Active Listing','Under Contract',' Offers Submitted '])assert.ok(isHotStage(s),s);
 for(const s of ['Opening','Lead','Attempted Contact','Spoke with Customer','Nurture','Closed','Trash','Cold Leads','Unknown',null])assert.equal(isHotStage(s),false);
});
test('Hot List includes non-due and held leads, respects reroutes, and links only available actions',()=>{
 const a=lead('A','Under Contract'),b=lead('B','Showing Homes'),c=lead('C','Lead');
 const rows=hotList([{...a,flowActionHeld:true},b,c,{...a,id:'D',flowOwnerId:8},{...b,id:'E',assignedUserId:8,flowOwnerId:7}], [{leadId:'B'}],7);
 assert.deepEqual(rows.map(x=>x.lead.id),['B','A','E']);assert.equal(rows[1].action,undefined);assert.deepEqual(hotList([a],[],null),[]);
});
test('an overdue hot action outranks ordinary work without removing it',()=>{
 const ordinary={...lead('A','Lead'),cadenceStatus:'overdue',overdueTaskCount:3,governanceScore:0};
 const hot={...lead('B','Showing Homes'),cadenceStatus:'overdue',governanceScore:95};
 assert.deepEqual(buildFlowQueue([ordinary,hot],[],7).map(x=>x.leadId),['B','A']);
 assert.equal(overdueHotAction({...hot,cadenceStatus:'current',nextTaskAt:'2030-01-01'},Date.parse('2026-01-01')),false);
 assert.ok(overdueHotAction({...hot,cadenceStatus:'current',overdueTaskCount:1},Date.now()));
});
test('the roster renders an available action separately from contacts without work',()=>{
 require.extensions['.tsx']=(m,f)=>m._compile(ts.transpileModule(fs.readFileSync(f,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText,f);
 const React=require('react'),{renderToStaticMarkup}=require('react-dom/server');
 const {HotList}=require('../components/HotList.tsx');
 const a=lead('Alex','Active Listing'),b=lead('Kai','Met with Customer');
 const markup=renderToStaticMarkup(React.createElement(HotList,{customers:[a,b,lead('Other','Lead')],queue:[{leadId:'Kai',lead:{...b,cadenceStatus:'overdue'},recommendedAction:'Call'}],brokerId:7}));
 assert.match(markup,/Kai.*Overdue.*View action.*Alex.*No action due.*View details/);
 assert.doesNotMatch(markup,/Other/);
});
test('each Hot List row links to its own FUB contact in a new tab with or without an action',()=>{
 const React=require('react'),{renderToStaticMarkup}=require('react-dom/server');
 const {HotList}=require('../components/HotList.tsx');
 const customers=[lead('123','Active Listing'),lead('456','Showing Homes'),lead('789','Lead')];
 const html=renderToStaticMarkup(React.createElement(HotList,{customers,queue:[{leadId:'456',lead:customers[1]}],brokerId:7}));
 const links=Array.from(html.matchAll(/<a class="hotFub" href="([^"]+)" target="_blank" rel="noopener noreferrer"[^>]*>Open in FUB/g),m=>m[1]);
 const base=(process.env.NEXT_PUBLIC_FUB_WEB_BASE_URL||'https://app.followupboss.com/2/people/view').replace(/\/+$/,'');
 assert.deepEqual(links,[base+'/456',base+'/123']);
});

test('partial rerank matches a full pass including ties, ownership changes and hot list',()=>{
 const {updateFlowQueue}=require('../lib/flow/engine.ts');
 const people=['a','b','c','d'].map(id=>lead(id,'Appointment Set'));
 const before=buildFlowQueue(people,[],7);
 assert.equal(before.length,4);
 const after=[people[0],{...people[1],assignedUserId:9},{...people[2],name:'Changed'},people[3]];
 assert.deepEqual(updateFlowQueue(before,after,new Map(after.slice(1,3).map(l=>[l.id,l])),[],7),buildFlowQueue(after,[],7));
});

test('startup sends only three early choices and rejects incomplete delivery',async()=>{
 const {readStartup,streamStartup}=require('../lib/flow/startup.ts');
 const full={ok:true,brokerId:5,brokers:[],total:4,customers:['private'],queue:['雪','a','b','c']};
 const frames=[];
 assert.deepEqual(await readStartup(streamStartup(full),x=>frames.push(x)),full);
 assert.deepEqual(frames,[{brokerId:5,brokers:[],total:4,queue:full.queue.slice(0,3)}]);
 await assert.rejects(readStartup(streamStartup({...full,total:9}),()=>{}));
 assert.deepEqual(await readStartup(Response.json(full),()=>assert.fail()),full);
});
