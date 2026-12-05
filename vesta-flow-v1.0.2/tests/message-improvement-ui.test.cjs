process.env.NODE_ENV='test';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),ts=require('typescript');
const root=path.resolve(__dirname,'..'),resolve=Module._resolveFilename;Module._resolveFilename=function(r,p,m,o){return resolve.call(this,r.startsWith('@/')?path.join(root,r.slice(2)):r,p,m,o)};
for(const ext of ['.ts','.tsx'])require.extensions[ext]=(m,f)=>m._compile(ts.transpileModule(fs.readFileSync(f,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText,f);
require.extensions['.css']=m=>{m.exports={}};
const React=require('react'),{act,create}=require('react-test-renderer'),Page=require('../app/message-review/page.tsx').default;global.IS_REACT_ACT_ENVIRONMENT=true;
test('manager can review an exact correction, publish its scoped rule and disable it',async()=>{
 const example={id:'e1',leadId:'42',brokerId:7,source:'live-editor',createdAt:'2026-12-05T12:00:00Z',originalBody:'Would a short conversation be useful?',editedBody:'Would a quick planning call be useful?',context:{name:'Synthetic Buyer',channel:'sms',pathId:'new',outcomeId:'no-response'},analysis:{changes:[],settingsChanges:[],patternFlags:[]},review:null};
 const report={ok:true,durable:true,summary:{drafts:1,comparableDrafts:1,editedDrafts:1,reviewedExamples:0,associatedActions:0},coverage:{versionsAnalyzed:1,savedVersions:1,complete:true,actionHistoryComplete:true},examples:[example],patterns:[],settingsChanges:[],cohorts:[],activeRules:[],regressionSuite:[],limitations:[],nextOffset:null};
 const previous=global.fetch,calls=[];global.fetch=async(url,init)=>{if(init?.method==='POST'){const x=JSON.parse(init.body);calls.push(x);if(x.kind==='example-review')example.review={...x,revision:1};if(x.kind==='rule-publish')report.activeRules=[{...x.rule,id:x.targetId,exampleId:x.exampleId,revision:1}];if(x.kind==='rule-disable')report.activeRules=[];return Response.json({ok:true,durable:true,id:x.id})}return Response.json(report)};
 let tree;const button=text=>tree.root.findAllByType('button').find(x=>x.children.includes(text));const input=label=>tree.root.findAllByType('input').find(x=>x.parent?.type==='label'&&x.parent.children.includes(label));
 try{
  await act(async()=>{tree=create(React.createElement(Page))});assert.ok(button('Save human review'));assert.equal(button('Publish tested wording rule').props.disabled,true);
  await act(async()=>{tree.root.findAllByType('select')[0].props.onChange({target:{value:'accepted'}});tree.root.findByType('textarea').props.onChange({target:{value:'Verified generic phrasing with supporting source.'}})});
  await act(async()=>button('Save human review').props.onClick());assert.equal(calls[0].kind,'example-review');
  await act(async()=>{input('Exact phrase to replace').props.onChange({target:{value:'short conversation'}});input('Replacement phrase').props.onChange({target:{value:'quick planning call'}});const checkbox=tree.root.findAllByType('input').filter(x=>x.props.type==='checkbox').at(-1);checkbox.props.onChange({target:{checked:true}})});
  assert.equal(button('Publish tested wording rule').props.disabled,false);await act(async()=>button('Publish tested wording rule').props.onClick());assert.equal(calls[1].rule.scope.channel,'sms');assert.equal(calls[1].expectedText,example.editedBody);assert.equal(calls[1].actorUserId,undefined);
  await act(async()=>button('Approved wording').props.onClick());assert.ok(button('Disable this rule'));await act(async()=>button('Disable this rule').props.onClick());assert.equal(calls[2].kind,'rule-disable');assert.equal(calls[2].expectedRevision,1);assert.equal(report.activeRules.length,0);
 }finally{if(tree)await act(async()=>tree.unmount());global.fetch=previous}
});
