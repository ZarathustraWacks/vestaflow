import type {Context} from '../appointment/engine';
import {hiddenEvidenceText} from '../appointment/evidence-text';

export function brokerChoices(c:Context) {
  const s=c.composeSelection;
  const n=!s?c.nurtureSelection:undefined;
  return {
    condition:c.condition, conditionCleared:c.conditionCleared,
    nurture:n&&{approachId:n.approachId,phase:n.phase,sourceId:n.sourceId,reviewed:n.reviewed,values:n.reviewed?n.values:{}},

    selection:s && {templateId:s.templateId,revision:s.revision,phase:s.phase||'opening',
      reviewed:s.reviewed,hookMode:s.hookMode||'none',sourceIds:s.sourceIds,
      bindings:s.bindings||{},reference:s.reviewed?s.reference:'',values:s.reviewed?s.values||{}:{}}
  };
}

function text(v:unknown,max:number) {
  if(typeof v!=='string'||v.length>max||hiddenEvidenceText(v))throw Error('Invalid wording');
  return v.trim();
}
function fields(v:unknown){
  if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).length>16)throw Error('Invalid selection');
  return Object.fromEntries(Object.entries(v).map(([k,val])=>[text(k,80),text(val,420)]));
}

// Resolve every reference from the authenticated contact read. Client phrasing
// can guide a question but can never establish a customer fact or permission.
export function prepareBrief(c:Context,choices:any) {
  if(!choices||typeof choices.conditionCleared!=='boolean')throw Error('Missing choices');
  const recorded=c.condition||'',brokerCondition=text(choices.condition,1000);
  const clearance=choices.conditionCleared && !!recorded && brokerCondition===recorded;
  c.condition=recorded||brokerCondition;
  c.conditionCleared=false;
  const s=choices.selection,p=c.composition;
  const base={version:1,recordedCondition:recorded,brokerCondition,brokerReportsClearance:clearance};
  if(!s && choices.nurture){
    const n=choices.nurture;
    if(!['opening','follow-up','alternate-angle'].includes(n.phase)||typeof n.reviewed!=='boolean')throw Error('Invalid situation');
    const source=p?.sources.find(x=>x.id===n.sourceId&&x.usable&&!x.reviewOnly);
    if(n.reviewed&&!source)throw Error('Recheck the original source');
    return {...base,selection:{templateId:text(n.approachId,80),phase:n.phase,reviewed:n.reviewed,
      hookMode:'check',sources:source?[{id:source.id,kind:source.kind,at:source.at,text:source.text.slice(0,420)}]:[],
      values:n.reviewed?fields(n.values):{}}};
  }
  if(!s)return {...base,selection:undefined};
  // Unconfirmed suggestions are a strategy choice, never broker-verified
  // evidence. Rebuild the factual brief from the authenticated read alone.
  if(s.reviewed===false&&p&&p.personId===c.leadId&&
    ['opening','follow-up','alternate-angle'].includes(s.phase)&&/^OUT-\d{3}-[A-Z]$/.test(s.templateId)){
    return {...base,selection:{templateId:text(s.templateId,80),phase:s.phase,reviewed:false,
      hookMode:'none',reference:'',bindings:{},sources:[],values:{}}};
  }
  if(!p||p.personId!==c.leadId||p.revision!==s.revision||typeof s.reviewed!=='boolean'||
    !Array.isArray(s.sourceIds)||s.sourceIds.length>12||!['opening','follow-up','alternate-angle'].includes(s.phase)||
    !['check','noted','none'].includes(s.hookMode))throw Error('Invalid evidence');
  const bindings=fields(s.bindings),ids=new Set([...s.sourceIds.map((id:unknown)=>text(id,420)),...Object.values(bindings).filter(Boolean)]);
  if(ids.size>12)throw Error('Too many sources');
  const sources=[...ids].map(id=>{
    const src=p.sources.find(x=>x.id===id);
    if(!src||!src.usable||src.reviewOnly||hiddenEvidenceText(src.text))throw Error('Evidence unavailable');
    return {id:src.id,referenceIds:(src.references||[]).slice(0,2).map(r=>r.id),kind:src.kind,at:src.at,topic:src.topic,text:src.text.slice(0,1200)};
  });
  const reference=s.reviewed&&s.hookMode!=='none'?text(s.reference,220):'';
  if(s.reviewed&&s.hookMode!=='none'&&(!reference||!sources.length))throw Error('Review evidence');
  return {...base,selection:{templateId:text(s.templateId,80),phase:s.phase,reviewed:s.reviewed,
    hookMode:s.hookMode,reference,bindings,sources,values:s.reviewed?fields(s.values):{}}};
}
