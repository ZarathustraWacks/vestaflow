'use client';
import {composeTemplates,referenceFor,type ComposePacket,type ComposeSelection} from '@/lib/appointment/composition';
export default function EvidenceComposer({packet,selection,name,disabled,onChange,onRefresh}:{packet:ComposePacket;selection?:ComposeSelection;name:string;disabled:boolean;onChange:(s:ComposeSelection)=>void;onRefresh:()=>void}){
 const chosen=packet.sources.filter(s=>selection?.sourceIds.includes(s.id));
 const change=(patch:Partial<ComposeSelection>)=>{if(selection)onChange({...selection,...patch,reviewed:false,revision:packet.revision})};
 const choose=(id:string,checked:boolean)=>{if(!selection)return;const ids=checked?[...selection.sourceIds,id].slice(-3):selection.sourceIds.filter(s=>s!==id);const first=packet.sources.find(s=>s.id===ids[0]);change({sourceIds:ids,reference:referenceFor(first,name)})};
 return <section aria-label="Context-aware message composer" style={{padding:16,border:'1px solid #b8cbd0',borderRadius:12,margin:'16px 0'}}>
  <h3>Compose from customer evidence</h3><p>Transcript details come first. Customer messages, notes, next steps and property activity add context; summaries are supporting evidence. Choose the details relevant to this message.</p>
  <p>{Object.entries(packet.sourceCounts).map(([kind,count])=>kind.replaceAll('-',' ')+': '+count).join(' · ')||'No usable customer evidence returned.'}{packet.omitted>0?` · ${packet.omitted} additional items considered; the review list is bounded.`:''}</p>
  {packet.warnings.map(w=><p key={w} role="status">{w}</p>)}
  <button disabled={disabled} onClick={onRefresh}>Refresh message evidence</button>
  {selection?<>
   <label>Context-aware template<select aria-label="Context-aware template" disabled={disabled} value={selection.templateId} onChange={e=>change({templateId:e.target.value})}>{composeTemplates.map(t=><option key={t.id} value={t.id}>{t.label}</option>)}</select></label>
   <details><summary>Review all available signals and supporting passages</summary>{packet.sources.map(source=><article key={source.id} style={{borderTop:'1px solid #ccd8dc',padding:'8px 0'}}>
    <label><input type="checkbox" aria-label={'Use evidence '+source.id} disabled={disabled||!source.usable} checked={selection.sourceIds.includes(source.id)} onChange={e=>choose(source.id,e.target.checked)}/>{source.kind.replaceAll('-',' ')} · {source.at?new Date(source.at).toLocaleString():'Time not recorded'}</label>
    <p>{source.text}</p><small>{source.reason}</small>{source.references.map(r=><blockquote key={r.id}><p>{r.quote}</p><small>{r.speaker?`${r.speaker} · `:''}{r.id}</small></blockquote>)}
   </article>)}</details>
   <p>Selected evidence: {chosen.map(s=>s.kind.replaceAll('-',' ')).join(' + ')||'Choose at least one source above.'}</p>
   <label>Detail to check with the customer<textarea aria-label="Customer detail to reference" disabled={disabled} value={selection.reference} maxLength={220} onChange={e=>change({reference:e.target.value})}/></label>
   <p>This detail is phrased as a question in the draft. Check its meaning, current relevance and suitability for the recipient.</p>
   <label><input type="checkbox" aria-label="Reviewed message evidence" disabled={disabled||!chosen.length||!selection.reference.trim()} checked={selection.reviewed} onChange={e=>onChange({...selection,revision:packet.revision,reviewed:e.target.checked})}/> I reviewed the supporting evidence and this detail is appropriate to reference.</label>
  </>:<p>No supported detail is ready for these templates. Review the customer record and source availability before adding specifics.</p>}
 </section>;
}
