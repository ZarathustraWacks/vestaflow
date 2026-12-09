const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
require.extensions['.ts']=(m,f)=>m._compile(ts.transpileModule(fs.readFileSync(f,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,f);
const e=require('../lib/appointment/nurture/engine.ts'),hooks=require('../lib/appointment/nurture/detail-hooks.ts'),c=require('../lib/appointment/composition.ts'),adapter=require('../lib/appointment/nurture/context-compose.ts'),{propertyTechniqueBlocked}=require('../lib/appointment/nurture/connection.ts');
const now='2026-12-08T20:00:00Z',at='2026-12-08T19:00:00Z',person='42';
function context(t,m){
 const fields=[...new Set([...t.requiredFacts,...m.requiredSlots.filter(k=>k!=='broker_name')])];
 return {personId:person,ownerId:'7',senderBrokerId:'7',firstName:'Jordan',brokerName:'Synthetic Broker',identityVerified:true,ownerVerified:true,sopVersion:'synthetic-sop',channel:m.channel,channelPermitted:true,stageEligible:true,duplicateConflict:false,coverageComplete:true,cadenceDue:true,latestEvidenceAt:at,evidenceCutoff:now,pendingCustomerReply:false,signals:[{code:t.signalCode,personId:person,sourceIds:['crm:proof'],observedAt:at,eventAt:at,validUntil:'2026-12-09T20:00:00Z',status:'unknown',verified:true,reviewedApproachIds:[m.approachId]}],facts:Object.fromEntries(fields.map(k=>[k,{personId:person,sourceId:'crm:proof',kind:m.slotKinds[k]||'customer-statement',value:k==='resource_link'?'https://example.test/resource':k.replaceAll('_',' '),at,verified:true,customerSafe:true}])),conversations:[],history:[],now,timeZone:'America/Chicago'};
}
test('the complete 60/180 catalog has a detail-hook plan for every one of 1080 variants',()=>{
 assert.deepEqual(hooks.situationCoverage,{situations:60,approaches:180,contentUnits:540,channelDrafts:1080,approachesWithDetailHooks:180});
 assert.equal(new Set(hooks.situationApproaches.map(a=>a.id)).size,180);assert.equal(new Set(hooks.situationApproaches.map(a=>a.hookId)).size,180);
 for(const m of e.library.messages){const a=hooks.situationApproaches.find(a=>a.id===m.approachId);assert.ok(a,m.id);assert.equal(a.techniqueId,m.techniqueId);assert.ok(a.detailHook.frames.every(f=>f.includes('{{detail}}')));}
});
test('all 1080 original variants render with traceable customer-detail hooks and real-send prerequisites',()=>{
 for(const m of e.library.messages){
  const t=e.library.techniques.find(t=>t.id===m.techniqueId),ctx=context(t,m),entry=hooks.situationApproaches.find(a=>a.id===m.approachId),detailHook={text:'I have your daughter’s building noted as a search priority. ',sourceIds:['call:proof:digest:17']};
  if(m.phase!=='opening')ctx.history=[{personId:person,contentId:m.approachId+'.opening',techniqueId:t.id,approachId:m.approachId,phase:'opening',channel:m.channel,body:'Synthetic earlier sent message',at:'2026-12-08T19:30:00Z',signalKey:person+':'+t.signalCode+':crm:proof',kind:'sent'}];
  const p=e.propose(ctx,{techniqueId:t.id,approachId:m.approachId,phase:m.phase,detailHook});assert.equal(p.status,'broker-review',m.id+': '+p.reason);assert.match(p.body,/daughter’s building/);assert.ok(p.evidenceIds.includes('call:proof:digest:17'));assert.doesNotMatch(p.body,/{{/);
  const alternate=e.propose(ctx,{techniqueId:t.id,approachId:m.approachId,phase:m.phase,detailHook:{...detailHook,text:'I have your FHA condition noted for review. '}});assert.notEqual(alternate.evidenceFingerprint,p.evidenceFingerprint);
  assert.equal(entry.id,p.approachId);
 }
});
function adapterInput(entry,channel='sms'){
 const sel={templateId:entry.id,phase:'opening',sourceIds:['crm:proof'],reference:'you prefer a home near your daughter',reviewed:true,reviewedAt:now,revision:'fixture',hookMode:'noted',values:{},bindings:{}};
 const fields=adapter.situationFields(sel,channel);for(const k of fields){sel.values[k]=k==='supported_channels'?(channel==='sms'?'text messages':'email'):k==='resource_link'?'https://example.test/resource':k.replaceAll('_',' ');sel.bindings[k]='crm:proof';}
 const text=Object.values(sel.values).join('; ')+'; you prefer a home near your daughter. Customer requests a property discussion about buying a home; timing, lease, relocation, preapproval and budget need review. Follow-up call requested.';
 const packet={version:c.COMPOSE_VERSION,personId:person,revision:'fixture',sources:[{id:'crm:proof',kind:entry.techniqueId==='OUT-041'?'customer-message':'confirmed-transcript',topic:'needs',text,at,rank:80,usable:true,reason:'Synthetic reviewed source',references:[]}],coverage:{},warnings:[],omitted:0,sourceCounts:{'crm-note':1},contactPreferenceReview:false,timingHold:false,delivery:{ownerId:'7',brokerName:'Synthetic Broker',coverageComplete:true,cadenceDue:true,conversations:[],outbound:[]}};
 return {leadId:person,name:'Jordan',channel,packet,selection:sel,waiting:false,now:new Date(now)};
}
test('every approach reaches the evidence adapter; property claims retain their verification hold',()=>{
 let rendered=0,held=0;
 for(const entry of hooks.situationApproaches)for(const channel of ['sms','email']){
  const input=adapterInput(entry,channel),legacy={techniqueId:entry.techniqueId,approachId:entry.id,phase:'opening',sourceId:'crm:proof',values:input.selection.values,reviewed:true};
  if(propertyTechniqueBlocked(legacy,channel)){assert.throws(()=>c.composeProposal(input),/verified inventory/);held++;continue;}
  const p=c.composeProposal(input);assert.equal(p.libraryProposal.approachId,entry.id);assert.equal(p.hookId,entry.hookId);assert.ok(p.receipt.selectedSources.length);rendered++;
 }
 assert.equal(rendered+held,360);assert.ok(rendered>250);assert.ok(held>0);
});
test('required situation values must be supported by their bound source and fresh review',()=>{
 const entry=hooks.situationApproaches.find(a=>a.id==='OUT-012-C'),input=adapterInput(entry);input.selection.values.preapproval_progress_question='Invented loan approval';assert.throws(()=>c.composeProposal(input),/bind each value/);
 const expired=adapterInput(entry);expired.selection.reviewedAt='2026-12-01T20:00:00Z';assert.throws(()=>c.composeProposal(expired),/expired/);
 const wrong=adapterInput(entry);wrong.selection.bindings.preapproval_progress_question='someone-else';assert.throws(()=>c.composeProposal(wrong),/bind each value/);
});
test('a prepared or copied draft cannot unlock a follow-up; a matching actual outbound message can',()=>{
 const entry=hooks.situationApproaches.find(a=>a.id==='OUT-012-C'),input=adapterInput(entry),first=c.composeProposal(input),draft={leadId:person,id:'draft1',at:'2026-12-08T19:15:00Z',body:first.body,composition:first};
 const next={...input,selection:{...input.selection,phase:'follow-up'},drafts:[draft]};assert.throws(()=>c.composeProposal(next),/followup|eligible/);
 next.packet={...input.packet,delivery:{...input.packet.delivery,outbound:[{id:'sms1',body:first.body,at:'2026-12-08T19:30:00Z',brokerId:'7',channel:'sms'}]}};
 assert.equal(c.composeProposal(next).libraryProposal.approachId,entry.id);
 next.packet.delivery.outbound[0].brokerId='99';assert.throws(()=>c.composeProposal(next),/followup|eligible/);
});
