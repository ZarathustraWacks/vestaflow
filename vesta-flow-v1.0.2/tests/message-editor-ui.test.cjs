// Exercise React's test runtime even when the hosting build sets NODE_ENV=production.
process.env.NODE_ENV='test';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),ts=require('typescript');
const root=path.resolve(__dirname,'..'),resolve=Module._resolveFilename;
Module._resolveFilename=function(r,p,m,o){return resolve.call(this,r.startsWith('@/')?path.join(root,r.slice(2)):r,p,m,o)};
for(const extension of ['.ts','.tsx'])require.extensions[extension]=(m,f)=>m._compile(ts.transpileModule(fs.readFileSync(f,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText,f);
require.extensions['.css']=(m)=>{m.exports={}};
const React=require('react'),{act,create}=require('react-test-renderer'),AppointmentMessages=require('../components/AppointmentMessages.tsx').default;
const e=require('../lib/appointment/engine.ts'),a=require('../lib/appointment/editor.ts'),n=require('../lib/appointment/nurture/connection.ts');
global.IS_REACT_ACT_ENVIRONMENT=true;
const delay=ms=>new Promise(r=>setTimeout(r,ms));
test('actual editor accepts unfinished-scenario text, syncs exact edits/settings and reads/restores old versions',async()=>{
 const storage=new Map(),central=[];global.localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)};global.window={addEventListener(){},removeEventListener(){},setTimeout,clearTimeout};
 const previousFetch=global.fetch;global.fetch=async(input,init)=>{if(init?.method==='POST'){const item=JSON.parse(init.body);central.push(item);return Response.json({ok:true,durable:true,id:item.id,receivedAt:new Date().toISOString()})}return Response.json({ok:true,durable:true,items:central.slice().reverse(),nextBefore:null})};
 const lead={id:'42',name:'Synthetic Buyer',stage:'Lead',source:'Website',phones:['5550100'],emails:['test@example.test'],leadLane:'buyer',decisionSnapshotId:'s1'};lead.nurturePreparation=n.nurturePacket(lead,{}, {},true);
 const base=e.contextFor(lead),selection={...n.recommendedSelection(base.nurture),reviewed:false};let old=a.workingDraft(e.emptyWorkspace(),base,'legacy-draft','Older recovered wording');old=a.rememberEditor(old,{...base,nurtureSelection:selection},base,'Older feedback');
 storage.set('vesta:appointment-messages:v1:ui:7',JSON.stringify(old));
 let tree;try{
  await act(async()=>{tree=create(React.createElement(AppointmentMessages,{scope:'ui:7',brokerId:7,contacts:[lead],loadContact:async()=>({lead})}));await delay(20)});
  const editor=()=>tree.root.findByProps({'aria-label':'Editable proposed message'});
  assert.equal(editor().props.disabled,false);assert.equal(editor().props.value,'Older recovered wording');
  const wording='Her daughter lives in that building.\nAsk about that building specifically.';
  await act(async()=>editor().props.onChange({target:{value:wording}}));
  assert.equal(editor().props.value,wording);assert.equal(JSON.parse(storage.get('vesta:appointment-messages:v1:ui:7')).drafts.at(-1).body,wording);
  const manager=tree.root.findAllByType('input').find(x=>x.parent?.type==='label'&&x.parent.children.includes('Manager direction'));
  await act(async()=>manager.props.onChange({target:{value:'Keep the family relationship in context'}}));
  await act(async()=>{await delay(900)});
  assert.ok(central.some(x=>x.editedBody===wording&&x.context.managerReason==='Keep the family relationship in context'));assert.ok(central.some(x=>x.source==='browser-recovery'&&x.editedBody==='Older recovered wording'));
  assert.ok(central.every(x=>x.trainingEligible===false&&x.sent===false));
  const copy=tree.root.findAllByType('button').find(x=>x.children.includes('1. Copy message'));assert.equal(copy.props.disabled,true);
  await act(async()=>tree.root.findAllByType('button').find(x=>x.children.includes('Refresh saved history')).props.onClick());
  const oldArticle=tree.root.findAllByType('article').find(x=>x.findAllByType('p').some(p=>p.children.includes('Older recovered wording')));assert.ok(oldArticle);
  await act(async()=>oldArticle.findByType('button').props.onClick());assert.equal(editor().props.value,'Older recovered wording');
  const restored=JSON.parse(storage.get('vesta:appointment-messages:v1:ui:7'));assert.equal(restored.drafts.at(-1).contextKey.startsWith('unreviewed:'),true);assert.equal(restored.results.length,0);assert.equal(restored.drafts.at(-1).approvedKey,null);
  await act(async()=>tree.unmount());tree=null;
  await act(async()=>{tree=create(React.createElement(AppointmentMessages,{scope:'ui:7',brokerId:7,contacts:[lead],loadContact:async()=>({lead})}));await delay(20)});assert.equal(editor().props.value,'Older recovered wording');
 }finally{if(tree)await act(async()=>tree.unmount());global.fetch=previousFetch;delete global.localStorage;delete global.window;}
});

test('message search opens Vesta IDs, allows authorized records outside the queue and rejects another broker',async()=>{
 const storage=new Map(),loads=[];global.localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)};global.window={addEventListener(){},removeEventListener(){},setTimeout,clearTimeout};
 const previousFetch=global.fetch;global.fetch=async()=>Response.json({ok:true,durable:true,items:[],nextBefore:null});
 const lead=id=>({id,name:id==='146712'?'Synthetic Malek':'Synthetic Buyer '+id,stage:'Lead',source:'Website',phones:['5550100'],leadLane:'buyer'});
 let tree;
 try{
  await act(async()=>{tree=create(React.createElement(AppointmentMessages,{scope:'id-search',brokerId:7,contacts:[lead(42),lead('146712')],loadContact:async id=>{loads.push(id);if(id==='999')throw Error('This contact is assigned to another broker.');return {lead:lead(id)}}}));await delay(20)});
  const search=()=>tree.root.findByProps({placeholder:'Name, Vesta ID, stage or source'});
  const priority=()=>tree.root.findAllByType('select')[0];
  await act(async()=>search().props.onChange({target:{value:' 146712 '}}));
  const matching=priority().findAllByType('option').filter(x=>x.props.value==='146712');assert.equal(matching.length,1);assert.match(matching[0].children.join(''),/Vesta ID 146712/);
  await act(async()=>{search().props.onKeyDown({key:'Enter',preventDefault(){}});await delay(20)});
  assert.equal(priority().props.value,'146712');assert.ok(loads.includes('146712'));
  // An authorized record outside the active queue can be drafted for.
  await act(async()=>search().props.onChange({target:{value:'123456'}}));
  await act(async()=>{await tree.root.findAllByType('button').find(x=>x.children.includes('Open Vesta ID')).props.onClick();await delay(20)});
  assert.equal(priority().props.value,'123456');assert.equal(loads.filter(id=>id==='123456').length,1);
  assert.equal(tree.root.findAllByType('button').find(x=>x.children.includes('Generate message')).props.disabled,false);
  await act(async()=>search().props.onChange({target:{value:'999'}}));
  await act(async()=>{search().props.onKeyDown({key:'Enter',preventDefault(){}});await delay(20)});
  assert.equal(priority().props.value,'123456');assert.ok(tree.root.findAllByProps({role:'alert'}).some(x=>x.children.join('').includes('another broker')));
  await act(async()=>search().props.onChange({target:{value:'Synthetic Malek'}}));
  assert.equal(priority().findAllByType('option').filter(x=>x.props.value==='146712').length,1);
 }finally{if(tree)await act(async()=>tree.unmount());global.fetch=previousFetch;delete global.localStorage;delete global.window;}
});

test('composer reviews transcript details, drafts grounded wording and preserves edits when evidence changes',async()=>{
 const ce=require('../lib/appointment/composition.ts'),storage=new Map();global.localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)};global.window={addEventListener(){},removeEventListener(){},setTimeout,clearTimeout};
 const previousFetch=global.fetch;global.fetch=async(input,init)=>init?.method==='POST'?Response.json({ok:true,durable:true,id:JSON.parse(init.body).id}):Response.json({ok:true,durable:true,items:[],nextBefore:null});
 const base={id:'146742',name:'Keisha Example',stage:'Lead',source:'Website',leadLane:'buyer',phones:['5550100'],assignedUserId:7,assignedUserName:'Synthetic Broker'};let revision=1;
 const current=()=>{const at=new Date(Date.now()-60000).toISOString(),detail={lead:base,collections:{},availability:{notes:{ok:true},calls:{ok:true},textMessages:{ok:true}}};return {...base,compositionEvidence:ce.composePacket(detail,{ok:true,personId:'146742',facts:[{id:'fha',kind:'condition',topic:'financing',text:'Keisha needs FHA spot approval for the intended unit.',status:'confirmed',revision,evidence:[{callId:'c1',digest:'d1',segment:4,quote:'FHA approval is needed for the unit.'}]}],coverage:{}},null)}};
 let tree;
 try{
  await act(async()=>{tree=create(React.createElement(AppointmentMessages,{scope:'compose-evidence',brokerId:7,contacts:[base],loadContact:async()=>({lead:current()})}));await delay(20)});
  const editor=()=>tree.root.findByProps({'aria-label':'Editable proposed message'}),review=()=>tree.root.findByProps({'aria-label':'Reviewed message evidence'});
  assert.equal(review().props.checked,false);assert.equal(editor().props.value,'');
  await act(async()=>review().props.onChange({target:{checked:true}}));
  assert.equal(editor().props.value,''); // Evidence review alone no longer creates a draft.
  await act(async()=>tree.root.findAllByType('button').find(b=>b.children.includes('Use library wording')).props.onClick());
  assert.match(editor().props.value,/you need FHA spot approval/);
  await act(async()=>editor().props.onChange({target:{value:'My saved human wording about your FHA requirement.'}}));
  revision=2;await act(async()=>{tree.root.findAllByType('button').find(b=>b.children.includes('Refresh message evidence')).props.onClick();await delay(20)});
  assert.equal(editor().props.value,'My saved human wording about your FHA requirement.');assert.equal(review().props.checked,false);
  assert.equal(tree.root.findAllByType('button').find(b=>b.children.includes('1. Copy message')).props.disabled,true);
 }finally{if(tree)await act(async()=>tree.unmount());global.fetch=previousFetch;delete global.localStorage;delete global.window;}
});

test('copy rechecks current transcript evidence and retains wording if the source changed',async()=>{
 const ce=require('../lib/appointment/composition.ts'),storage=new Map();global.localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)};global.window={addEventListener(){},removeEventListener(){},setTimeout,clearTimeout};
 const previousFetch=global.fetch,previousClipboard=Object.getOwnPropertyDescriptor(navigator,'clipboard');let copies=0;
 Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{copies++}}});
 global.fetch=async(input,init)=>init?.method==='POST'?Response.json({ok:true,durable:true,id:JSON.parse(init.body).id}):Response.json({ok:true,durable:true,items:[],nextBefore:null});
 const base={id:'146742',name:'Keisha Example',stage:'Lead',source:'Website',leadLane:'buyer',phones:['5550100'],assignedUserId:7,assignedUserName:'Synthetic Broker'};let revision=1;
 const current=()=>({...base,compositionEvidence:ce.composePacket({lead:base,collections:{},availability:{notes:{ok:true},calls:{ok:true},textMessages:{ok:true}}},{ok:true,personId:'146742',facts:[{id:'fha',text:'Keisha needs FHA spot approval for the unit.',status:'confirmed',revision,evidence:[{callId:'c1',digest:'d1',segment:4,quote:'FHA approval is needed.'}]}],coverage:{}},null)});
 let tree;
 try{
  await act(async()=>{tree=create(React.createElement(AppointmentMessages,{scope:'compose-copy',brokerId:7,contacts:[base],loadContact:async()=>({lead:current()})}));await delay(20)});
  await act(async()=>tree.root.findByProps({'aria-label':'Reviewed message evidence'}).props.onChange({target:{checked:true}}));
  await act(async()=>tree.root.findAllByType('button').find(b=>b.children.includes('Use library wording')).props.onClick());
  const before=tree.root.findByProps({'aria-label':'Editable proposed message'}).props.value;assert.match(before,/FHA/);
  const consent=tree.root.findAllByType('input').find(x=>x.parent?.type==='label'&&x.parent.children.some(c=>typeof c==='string'&&c.includes('I checked the message')));
  await act(async()=>consent.props.onChange({target:{checked:true}}));revision=2;
  await act(async()=>{await tree.root.findAllByType('button').find(b=>b.children.includes('1. Copy message')).props.onClick()});
  assert.equal(copies,0);assert.equal(tree.root.findByProps({'aria-label':'Editable proposed message'}).props.value,before);
  assert.ok(tree.root.findAllByProps({role:'alert'}).some(x=>x.children.join('').includes('evidence or ownership changed')));
 }finally{if(tree)await act(async()=>tree.unmount());if(previousClipboard)Object.defineProperty(navigator,'clipboard',previousClipboard);else delete navigator.clipboard;global.fetch=previousFetch;delete global.localStorage;delete global.window;}
});

test('compact list click loads the exact nurture customer and enables generation even with conflicting cadence',async()=>{
 global.localStorage={getItem:()=>null,setItem(){}};global.window={addEventListener(){},removeEventListener(){},setTimeout,clearTimeout};
 const previousFetch=global.fetch;global.fetch=async()=>Response.json({ok:true,durable:true,items:[],nextBefore:null});
 let tree;const loads=[];
 try{
  await act(async()=>{tree=create(React.createElement(AppointmentMessages,{compact:true,scope:'list',brokerId:7,contacts:[{id:'42'}],initialLeadId:'42',loadContact:async id=>{loads.push(id);return {lead:{id,name:'Synthetic Nurture',stage:'Nurture',source:'Phone Animal',leadLane:'seller',contextConflict:true,cadenceStatus:'unknown'}}}}));await delay(20)});
  assert.deepEqual(loads,['42']);
  assert.equal(tree.root.findAllByType('button').find(x=>x.children.includes('Generate message')).props.disabled,false);
 }finally{if(tree)await act(async()=>tree.unmount());global.fetch=previousFetch;delete global.localStorage;delete global.window;}
});

test('completed starter fills empty editor and preserves broker wording on a second click',async()=>{
 const store=new Map();global.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};global.window={addEventListener(){},removeEventListener(){},setTimeout,clearTimeout};
 const previousFetch=global.fetch;let tree,id,n=0;
 const text='Would a timeline for tours and closing help?';
 global.fetch=async(url,init)=>{
  if(!String(url).includes('/api/message-agent'))return Response.json({ok:true,durable:true,items:[],nextBefore:null});
  if(init?.method==='POST'){id=JSON.parse(init.body).id;n++;return Response.json({id,status:'submitted',sent:false,personId:'42'})}
  return Response.json({id,personId:'42',channel:'sms',status:'complete',sent:false,result:{status:'draft',starter:true,sent:false,requiresReview:true,version:'test',message:n===1?text:'Alternative draft',subject:'',evidence:[],warnings:[],strategy:'Timing',generatedAt:new Date().toISOString(),evidenceAsOf:new Date().toISOString()}})
 };
 try{
  await act(async()=>{tree=create(React.createElement(AppointmentMessages,{compact:true,scope:'auto',brokerId:7,contacts:[{id:'42'}],initialLeadId:'42',loadContact:async id=>({lead:{id,name:'Synthetic',stage:'Nurture',leadLane:'buyer',cadenceStatus:'unknown'}})}));await delay(20)});
  const click=async label=>act(async()=>{tree.root.findAllByType('button').find(x=>x.children.includes(label)).props.onClick();await delay(30)});
  const field=()=>tree.root.findByProps({'aria-label':'Editable proposed message'});
  await click('Generate message');assert.equal(field().props.value,text);
  await act(async()=>field().props.onChange({target:{value:'Broker revision'}}));
  await click('Generate another message');assert.equal(n,2);assert.equal(field().props.value,'Broker revision');
 }finally{if(tree)await act(async()=>tree.unmount());global.fetch=previousFetch;delete global.localStorage;delete global.window;}
});
