const test=require('node:test'),assert=require('node:assert/strict'),ts=require('typescript'),fs=require('node:fs');
const api={};
new Function('exports',ts.transpile(fs.readFileSync('lib/recent-attempts.ts','utf8'),{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}))(api);
test('recent attempts cannot duplicate, cross owners, inflate totals or replace fresh detail',()=>{
 const now=Date.now(),at=new Date(now-3000).toISOString();
 const a={id:'45',personId:'21',ownerId:3,verified:true,outbound:true,at};
 const window={contract:'recent-call-attempts-v1',generatedAt:at,attempts:[a,a,{...a,id:'9',ownerId:7}]};
 const lead={id:21,assignedUserId:3,communicationAggregate:{calls:6}};
 const other={...lead,assignedUserId:5},newer={...lead,nextActionEvidence:{source:'targeted-fub-read',cutoff:new Date(now).toISOString()}};
 const people=[lead,other,newer], output=api.mergeRecent(people,window,now);
 assert.equal(output[0].nextActionEvidence.calls.length,1);
 assert.equal(output[0].nextActionEvidence.callHistoryComplete,false);
 assert.equal(output[0].communicationAggregate.calls,6);
 assert.equal(output[1],other);assert.equal(output[2],newer);
 assert.equal(api.mergeRecent(people,window,now+660000),people);
 assert.equal(api.mergeRecent(people,{...window,attempts:[{...a,outbound:false}]},now),people);
});
