const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
require.extensions['.ts']=(m,f)=>m._compile(ts.transpileModule(fs.readFileSync(f,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,f);
const {brokerChoices,prepareBrief}=require('../lib/message-agent/brief.ts');
function context(){return {leadId:'42',condition:'Lease ends in June',conditionCleared:true,composition:{personId:'42',revision:'rev',sources:[{id:'a',text:'My lease ends in June',usable:true}]},composeSelection:{templateId:'timing',sourceIds:['a'],reference:'Lease',phase:'follow-up',revision:'rev',reviewed:true,hookMode:'check',bindings:{lease:'a'},values:{lease:'June'}}}}
test('selected sources are hydrated from fresh authenticated evidence',()=>{
 const c=context(),b=brokerChoices(c);b.selection.sources=[{id:'a',text:'Fabrication'}];
 const packet=prepareBrief(c,b);assert.equal(packet.selection.sources[0].text,'My lease ends in June');assert.equal(packet.selection.phase,'follow-up');
 assert.equal(packet.brokerReportsClearance,true);assert.equal(c.conditionCleared,false);
});
test('stale, mismatched and unavailable selections fail closed',()=>{
 for(const change of [{personId:'2'},{revision:'old'},{sources:[]},{sources:[{id:'a',text:'hidden',usable:false}]}]){
 const c=context();Object.assign(c.composition,change);assert.throws(()=>prepareBrief(c,brokerChoices(c)))}
});
test('unreviewed suggestions cannot supply reference wording or fact values',()=>{
 const c=context();c.composeSelection.reviewed=false;const packet=prepareBrief(c,brokerChoices(c));
 assert.equal(packet.selection.reference,'');assert.deepEqual(packet.selection.values,{});
});

test('unreviewed approach survives a new source revision without importing old facts',()=>{
 const c=context();
 Object.assign(c.composeSelection,{reviewed:false,templateId:'OUT-060-B',revision:'stale',bindings:{lease:'removed'}});
 const choices=brokerChoices(c);
 const brief=prepareBrief(c,choices);
 assert.equal(brief.selection.templateId,'OUT-060-B');
 assert.equal(brief.recordedCondition,'Lease ends in June');
 assert.deepEqual(brief.selection.sources,[]);
 assert.deepEqual(brief.selection.bindings,{});
 assert.equal(brief.selection.reference,'');
 choices.selection.reviewed=true;
 assert.throws(()=>prepareBrief(c,choices));
});
