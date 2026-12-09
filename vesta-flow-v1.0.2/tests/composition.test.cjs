const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),ts=require('typescript');
const root=path.resolve(__dirname,'..'),resolve=Module._resolveFilename;
Module._resolveFilename=function(r,p,m,o){return resolve.call(this,r.startsWith('@/')?path.join(root,r.slice(2)):r,p,m,o)};
for(const extension of ['.ts','.tsx'])require.extensions[extension]=(m,f)=>m._compile(ts.transpileModule(fs.readFileSync(f,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText,f);
const c=require('../lib/appointment/composition.ts'),e=require('../lib/appointment/engine.ts'),a=require('../lib/appointment/editor.ts'),f=require('../lib/appointment/feedback.ts');
const now=Date.now(),at=new Date(now-3600000).toISOString(),id='146742';
const lead=()=>({id,name:'Keisha Example',stage:'Lead',source:'Website',leadLane:'buyer',phones:['5550100'],decisionSnapshotId:'s1',assignedUserId:7,assignedUserName:'Synthetic Broker'});
const detail=()=>({lead:lead(),availability:Object.fromEntries(['notes','calls','textMessages','events','appointments','tasks'].map(k=>[k,{ok:true}])),collections:{notes:[],calls:[],textMessages:[],events:[],appointments:[]},tasks:[]});
const fact=(patch={})=>({id:'fha',kind:'condition',topic:'financing',status:'confirmed',revision:2,text:'Keisha needs FHA spot approval for the intended unit.',sourceAt:at,evidence:[{callId:'call1',digest:'digest1',segment:4,quote:'We need FHA approval for this condo.',speakerName:'Customer',timestamp:at}],...patch});
const transcript=(facts=[fact()])=>({ok:true,personId:id,facts,confirmed:facts.filter(f=>f.status==='confirmed'),coverage:{archiveLastCaptureAt:at}});
const summary=()=>({ok:true,calls:[{id:'s1',contactId:id,identityVerified:true,analysisComplete:true,summary:'FHA approval is already complete.',at}]});
const selection=p=>({...c.defaultComposeSelection(p,'Keisha Example'),reviewed:true,reviewedAt:new Date().toISOString()});
test('dialogue outranks summaries and every inserted detail retains source passages',()=>{
 const d=detail();d.collections.textMessages=[{id:1,personId:id,direction:'inbound',message:'Could we talk about the FHA spot approval next step?',created:at}];d.collections.events=[{id:2,personId:id,type:'Saved Property',description:'Viewed a condo',created:at}];
 const p=c.composePacket(d,transcript(),summary());assert.equal(p.sources[0].kind,'confirmed-transcript');assert.equal(p.sources.find(s=>s.kind==='summary').usable,false);assert.equal(p.sources.find(s=>s.kind==='property-activity').usable,false);
 const proposal=c.composeProposal({leadId:id,name:'Keisha',channel:'sms',packet:p,selection:selection(p),waiting:false});
 assert.match(proposal.body,/FHA spot approval/i);assert.equal(proposal.templateId,'OUT-041-B');assert.doesNotMatch(proposal.body,/approval is already complete/);assert.equal(proposal.receipt.selectedSources[0].references[0].id,'fub:textMessages:1');assert.equal(p.sources.find(s=>s.kind==='confirmed-transcript').references[0].id,'call:call1:digest1:4');
});
test('wrong customer, stale review and unresolved newer evidence fail closed',()=>{
 const p=c.composePacket(detail(),{...transcript(),personId:'999'},summary());assert.equal(p.coverage.transcripts,false);assert.ok(!p.sources.some(s=>s.kind.includes('transcript')));
 const old=c.composePacket(detail(),transcript(),summary());const changed=c.composePacket(detail(),transcript([fact({revision:3,newerEvidenceNeedsReview:true})]),summary());
 assert.equal(changed.sources.find(s=>s.kind==='confirmed-transcript').usable,false);
 assert.throws(()=>c.composeProposal({leadId:id,name:'Keisha',channel:'sms',packet:changed,selection:selection(old),waiting:false}),/evidence changed/);
 assert.throws(()=>c.composeProposal({leadId:'999',name:'Other',channel:'sms',packet:old,selection:selection(old),waiting:false}),/evidence changed/);
});
test('proposed transcript findings require explicit review; conflicts are not asserted',()=>{
 const d=detail(),p=c.composePacket(d,transcript([fact({status:'proposed'})]),summary());
 assert.equal(p.sources[0].kind,'transcript-finding');assert.throws(()=>c.composeProposal({leadId:id,name:'Keisha',channel:'sms',packet:p,selection:c.defaultComposeSelection(p,'Keisha'),waiting:false}),/review/);
 d.collections.textMessages=[{id:1,personId:id,direction:'inbound',message:'Actually FHA approval is no longer needed.',created:new Date(now-1000).toISOString()}];
 const next=c.composePacket(d,transcript(),summary());assert.equal(next.sources.find(s=>s.kind==='confirmed-transcript').usable,false);assert.equal(next.sources.find(s=>s.kind==='summary').usable,false);
});
test('timing restrictions and latest customer stop request survive evidence limits',()=>{
 const d=detail();d.collections.textMessages=[{id:1,personId:id,direction:'inbound',message:'Please stop contacting me.',created:new Date(now-1000).toISOString()}];
 const p=c.composePacket(d,transcript(Array.from({length:90},(_,i)=>fact({id:'f'+i}))),summary());assert.ok(p.omitted>0);assert.equal(p.sourceCounts.transcript,90);assert.ok(p.sources.some(s=>s.kind==='customer-message'));assert.equal(p.contactPreferenceReview,true);
 assert.throws(()=>c.composeProposal({leadId:id,name:'Keisha',channel:'sms',packet:p,selection:selection(p),waiting:false}),/contact-preference/);
 const clean=c.composePacket(detail(),transcript(),summary());assert.throws(()=>c.composeProposal({leadId:id,name:'Keisha',channel:'sms',packet:clean,selection:{...selection(clean),templateId:'OUT-019-A'},waiting:true}),/timing/);
});
test('all CRM signal types are considered without inventing activity preferences',()=>{
 const d=detail();for(const key of ['notes','calls','textMessages','events','appointments'])d.collections[key]=[{id:key,personId:id,body:key,created:at}];d.tasks=[{id:'task1',personId:id,name:'Confirm next steps',dueAt:at}];
 const p=c.composePacket(d,transcript(),summary());for(const k of ['crm-note','call-record','broker-message','property-activity','appointment','task','summary'])assert.ok(p.sources.some(s=>s.kind===k),k);
 const mismatch=c.composePacket({...d,collections:{notes:[{id:'wrong',personId:'999',body:'Private unrelated customer',created:at}]}},null,{ok:true,calls:[{...summary().calls[0],contactId:'999'}]});assert.equal(mismatch.sources.length,2);assert.ok(!mismatch.sources.some(s=>s.text.includes('Private')));
});
test('evidence-based preparation preserves human edits and central source receipts',()=>{
 const p=c.composePacket(detail(),transcript(),summary()),l={...lead(),compositionEvidence:p},ctx=e.contextFor(l);ctx.composeSelection=selection(p);
 let w=e.prepare(e.emptyWorkspace(),ctx,'draft');assert.ok(w.drafts[0].composition);w=a.saveWorkingText(w,'draft','Human wording about the same FHA requirement.');w=a.rememberEditor(w,ctx,e.contextFor(l));
 const resumed=a.resumeEditor(w,l);assert.equal(resumed.context.composeSelection.reviewed,true);assert.equal(w.drafts[0].body,'Human wording about the same FHA requirement.');
 const event=f.messageEvidence(w,ctx,e.contextFor(l),w.drafts[0].body,'');assert.equal(event.evidence.revision,p.revision);assert.equal(event.evidence.selectedSources[0].kind,'confirmed-transcript');assert.equal(event.context.compositionRevision,p.revision);assert.equal(event.sent,false);assert.ok(JSON.stringify(event).length<64000);
});
test('source revisions are deterministic but change when content or coverage changes',()=>{
 const d=detail(),p=c.composePacket(d,transcript(),summary());assert.equal(c.composePacket(d,transcript(),summary()).revision,p.revision);
 assert.notEqual(c.composePacket(d,transcript([fact({text:'Keisha prefers a different building.'})]),summary()).revision,p.revision);
 const unavailable=c.composePacket(d,{...transcript(),coverage:{currentCheckUnavailable:true}},summary());assert.equal(unavailable.sources.find(s=>s.kind==='confirmed-transcript').usable,false);
 assert.equal(c.composePacket(d,transcript(),{...summary(),status:{stale:true}}).coverage.summaries,false);
});
test('contact-specific alternatives and family details render for SMS and email',()=>{
 const p=c.composePacket(detail(),transcript([fact({id:'family',text:'Keisha is considering the building where her daughter lives.',topic:'family'})]),null);
 const sel={...selection(p),templateId:'OUT-058-A'};const body=c.composeProposal({leadId:id,name:'Keisha',channel:'email',packet:p,selection:sel,waiting:false}).body;
 assert.match(body,/you are considering the building where your daughter lives/);assert.match(body,/Vesta Preferred/);assert.ok(body.includes('\n\n')); assert.match(body,/Vesta Preferred/);
});

test('server evidence loading is private, independently fallible and customer scoped',async()=>{
 const {loadCompositionSources,withCompositionEvidence}=require('../lib/appointment/load-composition.ts'),prior=global.fetch,env={...process.env};const requests=[];
 process.env.VESTA_LEARNING_API_URL='https://source.example.test';process.env.VESTA_LEARNING_API_KEY='synthetic-key';
 try{global.fetch=async(url,options)=>{requests.push({url,options});return url.includes('transcript-facts')?Response.json(transcript()):Response.json({error:'unavailable'},{status:503})};
  const sources=await loadCompositionSources(id),loaded=await withCompositionEvidence(detail(),sources);
  assert.equal(requests.length,2);assert.ok(requests.every(r=>r.options.cache==='no-store'&&r.options.redirect==='error'&&r.options.headers.Authorization==='Bearer synthetic-key'));
  assert.equal(loaded.lead.compositionEvidence.coverage.transcripts,true);assert.equal(loaded.lead.compositionEvidence.coverage.summaries,false);assert.ok(!JSON.stringify(loaded).includes('synthetic-key'));
  assert.deepEqual(await loadCompositionSources(id,true),[null,null]);assert.equal(requests.length,2);
 }finally{global.fetch=prior;process.env=env;}
});

test('customer pause and stop requests govern composition across texts and transcripts',()=>{
 const d=detail();d.collections.textMessages=[{id:'pause',personId:id,direction:'incoming',message:'I am not ready; please wait.',created:new Date(now-1000).toISOString()}];
 const p=c.composePacket(d,transcript(),summary()),sel=selection(p);assert.equal(p.timingHold,true);assert.equal(sel.templateId,'OUT-060-B');
 assert.throws(()=>c.composeProposal({leadId:id,name:'Keisha',channel:'sms',packet:p,selection:{...sel,templateId:'OUT-019-A'},waiting:false}),/timing/);
 const stopped=c.composePacket(detail(),transcript([fact({text:'Keisha asked us to stop contacting her.'})]),null);
 assert.equal(stopped.contactPreferenceReview,true);assert.match(e.preparationGate(e.contextFor({...lead(),compositionEvidence:stopped})),/contact preference/);
});
