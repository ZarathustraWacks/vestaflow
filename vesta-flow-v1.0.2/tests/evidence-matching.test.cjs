const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
require.extensions['.ts']=(m,f)=>m._compile(ts.transpileModule(fs.readFileSync(f,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,f);
const c=require('../lib/appointment/composition.ts'),a=require('../lib/appointment/nurture/context-compose.ts');
const at='2026-12-08T19:00:00Z',now='2026-12-08T20:00:00Z';
const detail=()=>({lead:{id:'42',name:'Jordan Example',assignedUserId:7,assignedUserName:'Test Broker',stage:'Lead',source:'Website'},collections:{notes:[],textMessages:[],calls:[]},availability:Object.fromEntries(['notes','calls','textMessages','appointments','tasks','events'].map(k=>[k,{ok:true}]))});
const fact=(id,text,topic='property',patch={})=>({id,text,topic,status:'confirmed',revision:1,sourceAt:at,evidence:[{callId:id,digest:'d',segment:1,quote:text,timestamp:at}],...patch});
const packet=(facts=[],d=detail())=>c.composePacket(d,{ok:true,personId:'42',facts,coverage:{archiveLastCaptureAt:at}},null,Date.parse(now));
const reviewed=s=>({...s,reviewed:true,reviewedAt:now});
const propose=(p,s)=>c.composeProposal({leadId:'42',name:'Jordan',packet:p,selection:reviewed(s),channel:'sms',waiting:false,now:new Date(now)});
test('internal brokerage workflow notes cannot become a customer goal or hook',()=>{
 const d=detail();d.collections.notes=[{id:'team',personId:'42',body:'How come eml-only leads do not get swept to your sphere? Let me make this an automation.',created:at}];
 const p=packet([],d),s=c.defaultComposeSelection(p,'Jordan');assert.equal(s.templateId,'OUT-059-A');assert.equal(s.hookMode,'none');assert.equal(s.reference,'');assert.match(s.values.permitted_relationship_context,/CRM stage/);
 const result=propose(p,s);assert.doesNotMatch(result.body,/automation|sphere|eml/i);assert.match(result.body,/What would you like help/);
 const wrong=c.selectionForApproach(p,'Jordan','OUT-058-A');assert.equal(wrong.values.historical_customer_goal,'');
});
test('unit FHA spot approval stays separate from borrower preapproval and carries related facts',()=>{
 const p=packet([fact('unit','Jordan needs FHA spot approval for the intended unit. Completion is unconfirmed. Next step: verify current status.','financing'),fact('family','Jordan is considering a unit in the South Commons building where her daughter lives.','family')]);
 const s=c.defaultComposeSelection(p,'Jordan');assert.equal(s.templateId,'OUT-033-B');assert.equal(s.sourceIds.length,2);assert.match(s.reference,/spot approval/);assert.match(s.reference,/daughter/);assert.doesNotMatch(s.reference,/Next step/);
 const result=propose(p,s);assert.match(result.body,/Completion is unconfirmed/i);assert.doesNotMatch(result.body,/approved|approval is complete/i);assert.equal(result.receipt.selectedSources.length,2);
 const preapproval=c.selectionForApproach(p,'Jordan','OUT-012-C');assert.equal(preapproval.values.preapproval_progress_question,'');
});
test('each required field uses its matching evidence; unrelated literal text is rejected',()=>{
 const p=packet([fact('family','Jordan wants a home near her daughter.','family'),fact('loan','Jordan is waiting for the lender to review her preapproval.','financing')]);
 const s=c.selectionForApproach(p,'Jordan','OUT-012-C');assert.match(s.values.preapproval_progress_question,/lender/);assert.deepEqual(s.sourceIds,[p.sources.find(s=>s.text.includes('lender')).id]);
 s.bindings.preapproval_progress_question=p.sources.find(s=>s.text.includes('daughter')).id;s.values.preapproval_progress_question='Jordan wants a home near her daughter.';
 assert.throws(()=>propose(p,s),/bind each value/);
});
test('proposed details use confirmation wording and revised evidence invalidates old claims',()=>{
 const p=packet([fact('need','Jordan wants a duplex near family.','property',{status:'proposed'})]),s=c.defaultComposeSelection(p,'Jordan');assert.equal(s.hookMode,'check');assert.match(propose(p,s).body,/still accurate/i);
 const revised=packet([fact('need','Jordan wants a duplex near family.','property',{newerEvidenceNeedsReview:true})]);assert.equal(c.defaultComposeSelection(revised,'Jordan').hookMode,'none');assert.throws(()=>propose(revised,s),/evidence changed/);
});
test('check-in situations use timing evidence and never substitute a building connection',()=>{
 const p=packet([fact('family','Jordan wants a condo in the building where her daughter lives.','family')]);
 const s=c.defaultComposeSelection(p,'Jordan',true);assert.equal(s.templateId,'OUT-060-B');assert.equal(s.hookMode,'none');assert.equal(s.sourceIds.length,0);assert.match(propose(p,s).body,/How often/);
 const long=packet([fact('long','Jordan wants a home '+('near family '.repeat(24)),'property')]);assert.equal(c.defaultComposeSelection(long,'Jordan').hookMode,'none');
});
test('new inquiry fields use the customer message while operational dates and IDs stay blank',()=>{
 const d=detail();d.collections.textMessages=[{id:'in',personId:'42',direction:'inbound',body:'Can you explain the condo approval requirement?',created:at}];
 const p=packet([fact('old','Jordan is considering a unit near family.','family')],d),s=c.defaultComposeSelection(p,'Jordan');assert.equal(s.templateId,'OUT-041-B');assert.equal(s.values.inquiry_event_at,at);assert.match(s.values.inquiry_topic,/approval requirement/);
 const appt=c.selectionForApproach(p,'Jordan','OUT-044-A');assert.equal(appt.values.confirmed_appointment_id,'');
});

test('new broker voicemail beyond the preview limit flags unit approval for review without claiming completion',()=>{
 const voicemail='Approval requirement or status: Hey, Jordan, this is the realtor. '+('I wanted to check the options for this building. '.repeat(10))+'I can check if the agents are willing to do a spot approval. Completion is not confirmed.';
 const p=packet([fact('clarification','Jordan needs FHA spot approval for the intended unit. Completion is unconfirmed.','financing',{newerEvidenceNeedsReview:true}),fact('voicemail',voicemail,'financing',{status:'proposed'}),fact('borrower','Jordan has borrower FHA preapproval.','financing')]);
 const s=c.defaultComposeSelection(p,'Jordan');assert.equal(s.templateId,'OUT-033-B');assert.equal(s.hookMode,'none');assert.equal(s.values.customer_concern,'');assert.ok(p.warnings.some(w=>/Unit-specific approval/.test(w)));assert.ok(p.sources.find(s=>s.id.includes('voicemail')).text.includes('spot approval'));
 assert.throws(()=>propose(p,s),/bind each value/);
});

test('the word context and unrelated historical property costs cannot establish a contact preference',()=>{
 const p=packet([fact('context',"Customer-stated context: Two years ago, the HOA was $900 and going up, so I decided against that property.",'property')]);
 const s=c.defaultComposeSelection(p,'Jordan',true);assert.equal(s.hookMode,'none');assert.match(s.values.permitted_preference_review,/CRM stage/);assert.equal(s.sourceIds.length,0);
});

test('hidden FUB bodies cannot become inquiry facts or hooks while archive context remains usable',()=>{
 const d=detail(),hidden='* Body is hidden for privacy reasons *';
 d.collections.textMessages=[{id:'hidden',personId:'42',direction:'inbound',body:hidden,created:at}];
 const p=packet([fact('goal','Jordan wants a duplex home near family.')],d),s=c.defaultComposeSelection(p,'Jordan');
 assert.equal(p.coverage.transcripts,true);assert.ok(p.sources.some(s=>s.kind==='confirmed-transcript'));
 assert.ok(!p.sources.some(s=>s.text.includes('privacy reasons')));assert.match(p.warnings.join(' '),/placeholders were excluded/i);
 assert.equal(p.delivery.pendingReplyAt,at);assert.equal(s.templateId,'OUT-041-B');assert.equal(s.values.inquiry_topic,'');assert.equal(s.reference,'');
 // A call provides context, never fabricated wording for a newer hidden SMS.
 assert.throws(()=>propose(p,s),/required facts/);
 const contextual=c.selectionForApproach(p,'Jordan','OUT-058-A');assert.match(contextual.reference,/duplex home near family/);
});
test('HTML redactions and stale selected placeholders are rejected without clearing real stop signals',()=>{
 const d=detail();d.collections.textMessages=[{id:'hidden',personId:'42',direction:'inbound',body:'<p>* Body is hidden for privacy reasons *</p>',created:at},{id:'stop',personId:'42',direction:'inbound',body:'Please stop contacting me.',created:'2026-12-08T18:00:00Z'}];
 const p=packet([],d);assert.equal(p.contactPreferenceReview,true);assert.ok(p.sources.some(s=>s.text==='Please stop contacting me.'));
 const clean=packet([fact('goal','Jordan wants a duplex home near family.')]),s=c.defaultComposeSelection(clean,'Jordan');s.reference='* Body is hidden for privacy reasons *';assert.throws(()=>propose(clean,s),/unavailable source wording/);
 const forged={id:'old',kind:'customer-message',text:'* Body is hidden for privacy reasons *',usable:true,rank:90,at,topic:'needs',references:[]};
 assert.equal(c.referenceFor(forged,'Jordan'),'');assert.equal(a.suggestedFields('OUT-041-B',[forged],'sms').values.inquiry_topic,'');
});
