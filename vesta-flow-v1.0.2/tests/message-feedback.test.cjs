const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
require.extensions['.ts']=(m,f)=>m._compile(ts.transpileModule(fs.readFileSync(f,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,f);
const e=require('../lib/appointment/engine.ts'),a=require('../lib/appointment/editor.ts'),f=require('../lib/appointment/feedback.ts');
const context=()=>e.contextFor({id:'42',name:'Synthetic Buyer',stage:'Lead',source:'Website',phones:['555'],leadLane:'buyer',decisionSnapshotId:'s1'});
test('manual composition preserves exact text with unfinished setup and requires explicit rebase',()=>{
 const c=context(),w=a.workingDraft(e.emptyWorkspace(),c,'manual','Her daughter lives in that building.\nKeep this relationship.');
 assert.equal(w.drafts[0].body,'Her daughter lives in that building.\nKeep this relationship.');assert.throws(()=>e.reviewDraft(w,c,'manual'),/changed/);
 const held=e.hold(w,c,'manual','Review the family relationship','held');assert.equal(held.held[0].originalBody,null);assert.equal(held.held[0].sent,false);
 const edited=a.rebaseWorkingText(w,c,'manual','probe');assert.equal(e.reviewDraft(edited,c,'manual').drafts.at(-1).status,'approved');assert.equal(edited.results.length,0);
});
test('human evidence retains original, changed settings and selected source without importing unrelated notes',()=>{
 const c=context(),w=e.prepare(e.emptyWorkspace(),c,'d');const chosen={...c,channel:'email',condition:'Daughter lives in the building',managerReason:'Ask about the same building'};
 const evidence=f.messageEvidence(w,chosen,c,'A different human message','The summary missed the daughter');
 assert.equal(evidence.originalBody,w.drafts[0].body);assert.equal(evidence.editedBody,'A different human message');assert.equal(evidence.context.channel,'email');assert.equal(evidence.baselineContext.channel,'sms');assert.equal(evidence.holdReason,'The summary missed the daughter');assert.equal(evidence.trainingEligible,false);assert.equal(evidence.sent,false);
});
test('browser migration recovers proposals, edits, held examples and settings with stable content IDs',()=>{
 const c=context();let w=e.prepare(e.emptyWorkspace(),c,'d');w=a.saveWorkingText(w,'d','Old edited wording');w=a.rememberEditor(w,{...c,channel:'email'},c,'Old reason');
 const recovered=f.recoveredMessages(w);assert.ok(recovered.some(x=>x.editedBody==='Old edited wording'));assert.ok(recovered.some(x=>x.kind==='configuration'&&x.context.channel==='email'));assert.deepEqual(f.recoveredMessages(w),recovered);assert.ok(recovered.every(x=>x.recoveryNote&&x.sent===false));
 const changed=f.recoveredMessages(a.saveWorkingText(w,'d','Newer retained wording'));assert.notEqual(changed.find(x=>x.kind==='human-edit').id,recovered.find(x=>x.kind==='human-edit').id);
 const legacy=JSON.parse(JSON.stringify(w));legacy.drafts[0].contextKey='not recorded';assert.ok(f.recoveredMessages(legacy).some(x=>x.editedBody==='Old edited wording'&&x.context.leadId==='42'));
});
test('outbox coalesces pending typing but preserves in-flight versions and never clears malformed recovery',()=>{
 const c=context(),snapshot=f.messageEvidence(e.emptyWorkspace(),c,c,'wording',''),event={...snapshot,id:'one',createdAt:new Date().toISOString()};
 let box=f.queueMessage(f.readOutbox(null),event);box=f.queueMessage(box,{...event,id:'two',editedBody:'new'});assert.deepEqual(box.pending.map(x=>x.event.id),['two']);box.pending[0].sending=true;box=f.queueMessage(box,{...event,id:'three'});assert.deepEqual(box.pending.map(x=>x.event.id),['two','three']);
 assert.throws(()=>f.readOutbox('{"version":2}'),/not cleared/);let recovered={...event,id:'recovery',source:'browser-recovery'};box=f.queueMessage(box,recovered);assert.equal(f.queueMessage(box,recovered).pending.length,box.pending.length);
});

test('explicit restored provenance permits review of unsent wording but not delivery or other-customer duplicates',()=>{
 const c=context();let w=e.prepare(e.emptyWorkspace(),c,'old');const body=w.drafts[0].body;
 w=a.workingDraft(w,c,'restored',body,new Date(),'old');w=a.rebaseWorkingText(w,c,'restored','probe');assert.equal(e.reviewDraft(w,c,'restored').drafts.at(-1).status,'approved');
 const held=e.hold(e.prepare(e.emptyWorkspace(),c,'held'),c,'held','Hold this','h');let copy=a.workingDraft(held,c,'copy',held.drafts[0].body,new Date(),'held');copy=a.rebaseWorkingText(copy,c,'copy','probe');assert.throws(()=>e.reviewDraft(copy,c,'copy'),/already proposed/);
 const other={...c,leadId:'43'};let cross=e.prepare(e.emptyWorkspace(),c,'original');cross=a.workingDraft(cross,other,'different',cross.drafts[0].body,new Date(),'original');cross=a.rebaseWorkingText(cross,other,'different','probe');assert.throws(()=>e.reviewDraft(cross,other,'different'),/already proposed/);
});

test('older settings survive recovery even when no suggestion was ever generated',()=>{const c=context(),w=a.rememberEditor(e.emptyWorkspace(),{...c,managerReason:'Saved before any draft'},c);const [recovered]=f.recoveredMessages(w);assert.equal(recovered.context.managerReason,'Saved before any draft');assert.equal(recovered.originalBody,null);assert.equal(recovered.editedBody,'');assert.deepEqual(f.recoveredMessages(w),[recovered])});
