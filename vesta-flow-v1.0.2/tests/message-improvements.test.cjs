const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
require.extensions['.ts']=(m,f)=>m._compile(ts.transpileModule(fs.readFileSync(f,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,f);
const {applyMessageRule}=require('../lib/appointment/message-rules.ts'),e=require('../lib/appointment/engine.ts'),{messageEvidence}=require('../lib/appointment/feedback.ts');
const scope={channel:'sms',pathId:'new',outcomeId:'no-response',techniqueId:''},rule={id:'rule:a',revision:1,find:'short conversation',replace:'quick planning call',scope,reusableLanguageOnly:true};
const context={...scope,messageRuleSet:{revision:'version-a',rules:[rule]}};
test('published literal rule requires exact channel/path/outcome/situation and one occurrence',()=>{
 const body='Would a short conversation be useful?';assert.equal(applyMessageRule(body,context).body,'Would a quick planning call be useful?');
 for(const patch of [{channel:'email'},{pathId:'finance'},{outcomeId:'reply'}])assert.equal(applyMessageRule(body,{...context,...patch}).body,body);
 assert.equal(applyMessageRule(body,context,'OUT-059').body,body);assert.equal(applyMessageRule(body+' '+body,context).body,body+' '+body);
 assert.deepEqual(applyMessageRule(body,context).improvement.appliedRuleIds,['rule:a']);
});
test('rules cannot interpolate facts, combine replacements, or exceed message length',()=>{
 const body='Would a short conversation be useful?';const bad={...rule,replace:'Call 55512345'};assert.equal(applyMessageRule(body,{...context,messageRuleSet:{revision:'bad',rules:[bad]}}).body,body);
 const second={...rule,id:'rule:b',find:'quick planning call',replace:'lengthy discussion'};assert.equal(applyMessageRule(body,{...context,messageRuleSet:{revision:'both',rules:[rule,second]}}).body,'Would a quick planning call be useful?');
 assert.equal(applyMessageRule('x'.repeat(1782)+'short conversation',context).body.length,1800);
});
test('generation applies reviewed rules without granting approval or bypassing DNC and retains base wording',()=>{
 const c=e.contextFor({id:'42',name:'Synthetic Buyer',stage:'Lead',source:'Website',phones:['555'],decisionSnapshotId:'s1'}),baseline=e.prepare(e.emptyWorkspace(),c,'base').drafts[0];
 const find=baseline.body.slice(-45),replacement=find.replace('useful','helpful');const r={...rule,find,replace:replacement===find?'Would a quick planning call be useful?':replacement,scope:{channel:c.channel,pathId:c.pathId,outcomeId:c.outcomeId,techniqueId:''}};
 const next={...c,messageRuleSet:{revision:'approved-version',rules:[r]}},w=e.prepare(e.emptyWorkspace(),next,'updated'),draft=w.drafts[0];
 assert.equal(draft.improvement.version,'approved-version');assert.equal(draft.approvedKey,null);assert.equal(w.results.length,0);assert.throws(()=>e.prepare(e.emptyWorkspace(),{...next,dnc:true},'blocked'),/Do not contact/);
 const evidence=messageEvidence(w,next,c,draft.body,'');assert.equal(evidence.context.improvementVersion,'approved-version');assert.equal(evidence.proposal.improvement.baseBody,baseline.body);
});

test('rule-set refresh preserves human settings but retains the original suggestion version for measurements',()=>{
 const a=require('../lib/appointment/editor.ts');const lead={id:'42',name:'Synthetic Buyer',stage:'Lead',source:'Website',phones:['555'],decisionSnapshotId:'s1',messageRuleSet:{revision:'old',rules:[]}},base=e.contextFor(lead);
 let w=e.prepare(e.emptyWorkspace(),base,'d');w=a.rememberEditor(w,{...base,managerReason:'Keep the customer-specific relationship'},base);
 const resumed=a.resumeEditor(w,{...lead,messageRuleSet:{revision:'new',rules:[]}});assert.equal(resumed.context.managerReason,'Keep the customer-specific relationship');assert.equal(resumed.context.messageRuleSet.revision,'new');assert.throws(()=>e.reviewDraft(w,resumed.context,'d'),/changed/);
 assert.equal(messageEvidence(w,resumed.context,base,w.drafts[0].body,'').context.improvementVersion,'old');
});
