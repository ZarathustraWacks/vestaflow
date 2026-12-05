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
