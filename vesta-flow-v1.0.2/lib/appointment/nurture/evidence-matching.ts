import type {ComposeSource} from '../composition';
import {library} from './engine';
import {hookPlan} from './detail-hooks';
import {hiddenEvidenceText} from '../evidence-text';
// Workflow notes remain visible to reviewers, but cannot become customer claims.
export const internalEvidence=(s:ComposeSource)=>/\b(?:eml.only leads|swept to (?:your|the) sphere|make (?:it|this) an automation|pipeline automation|api key|internal note|assigned (?:broker|agent)|routing rule|sync error)\b/i.test(s.text);
export const automaticEvidence=(s:ComposeSource)=>s.usable&&!s.reviewOnly&&!hiddenEvidenceText(s.text)&&!s.references.some(r=>hiddenEvidenceText(r.quote))&&!internalEvidence(s)&&['confirmed-transcript','transcript-finding','customer-message'].includes(s.kind);
const rules:[RegExp,RegExp][]=[
 [/preapproval/,/\bpre.?approv|loan application|lender.*(?:review|document|application|status)|mortgage.*(?:application|approv)/i],
 [/lender_intro/,/lender|loan officer|mortgage.*(?:intro|connect)|introduc.*(?:lender|mortgage)/i],
 [/savings|down_payment/,/sav(?:e|ed|ing)|down.?payment|deposit/i],
 [/payment|cash_to_close/,/payment|afford|cash.to.close|closing cost|rate|budget/i],
 [/price_ceiling/,/budget|price|ceiling|maximum|\$|afford/i],
 [/named_locations/,/neighbou?rhood|location|area|district|commut|near|\b(?:in|around) [A-Z]/],
 [/named_features|fit_detail|search_feedback/,/bedroom|bath|duplex|garage|yard|floor|space|layout|feature|condo|unit|building|search|match/i],
 [/lease|renewal/,/lease|renew|rent/i],
 [/relocation|return_visit|visit_plan/,/relocat|mov(?:e|ing)|visit|town|travel|destination/i],
 [/target_window|target_season|promised_checkin|pause_end/,/check.?in|check back|call.*(?:next|later|after)|tim(?:e|ing)|wait|pause|month|year|spring|summer|fall|winter|ready|later/i],
 [/sell_first|sale_milestone|listing_preparation|valuation|sell_rent/,/sell|sale|listing|valuation|home value|rent/i],
 [/authorized_participants/,/authoriz|permission|include|join|co.buyer|partner|spouse/i],
 [/comparison/,/compar|versus|trade.?off|option/i],
 [/customer_concern/,/concern|question|approv|condition|need|require|resolve|uncertain|issue|hold|waiting/i],
 [/buy_rent/,/buy|rent|purchas/i],
 [/investment|analysis_request/,/invest|rental|return|cash.flow|analysis/i],
 [/disclosure/,/disclos/i],
 [/hoa_question/,/hoa|association|condo|building|spot approval/i],
 [/inspection/,/inspect|repair|estimate/i],
 [/title_permit/,/title|permit|zoning/i],
 [/inquiry/,/./],
 [/appointment|agreed_topic|agreed_next_step/,/appointment|consult|tour|showing|meeting|meet|call|next step|agreed/i],
 [/outstanding_request|unfulfilled_request/,/need|request|send|follow.?up|next step|waiting|please|could you|can you|promis/i],
 [/post_close_issue/,/clos|repair|warranty|issue|service/i],
 [/property_update/,/update|property|home|condo|unit/i],
 [/new_housing_need|historical_customer_goal/,/home|hous|property|buy|purchas|sell|rent|mov|condo|unit|building|search|budget|financ|approv/i],
 [/preference_review/,/\b(?:check.?in|contact(?:ing)?|text(?:ing|s)?|email(?:ing|s)?|call(?:ing|s)?|messag(?:e|es|ing)|frequency|pause|later|wait(?:ing)?|ready)\b/i]
];
export const policyField=(field:string)=>['permitted_relationship_context','permitted_preference_review'].includes(field);
export const manualField=(field:string)=>/(?:_id$|_at$|_date$|_dates$|window|season|verified|price|property_address|resource_link|specialist_name|appointment|sale_milestone|returned_market|authorized_participants|routed_question)/.test(field);
export function supportsField(field:string,s:ComposeSource){
 if(internalEvidence(s)||hiddenEvidenceText(s.text)||s.references.some(r=>hiddenEvidenceText(r.quote)))return false;
 if(policyField(field)&&s.kind==='crm-record')return true;
 if(!s.usable)return false;
 if(field.startsWith('preapproval_')&&(s.cues?.includes('unit-approval')||/spot approval|unit.*approv|condo.*approv/i.test(s.text)))return false;
 if(field==='inquiry_event_at'||field==='inquiry_topic')return s.kind==='customer-message';
 if(field==='permitted_relationship_context')return automaticEvidence(s);
 const rule=rules.find(([key])=>key.test(field));
 return rule?rule[1].test(s.text):manualField(field);
}
export function relevantSources(approachId:string,sources:ComposeSource[]){
 const t=library.techniques.find(t=>approachId.startsWith(t.id+'-'));if(!t)return [];
 const unitConcern=t.id==='OUT-033'&&sources.some(s=>s.cues?.includes('unit-approval'));
 return sources.filter(s=>automaticEvidence(s)&&(!unitConcern||s.cues?.includes('unit-approval'))&&(t.requiredFacts.some(k=>supportsField(k,s))||(!t.requiredFacts.length&&hookPlan(t).topics.includes(s.topic)))).sort((a,b)=>b.rank-a.rank||Date.parse(b.at||'1970')-Date.parse(a.at||'1970'));
}
export function recommendApproach(sources:ComposeSource[]){
 const direct=sources.filter(automaticEvidence);
 if(sources.some(s=>s.cues?.includes('unit-approval')||/spot approval|(?:condo|unit|building).*(?:approval|eligib)/i.test(s.text)))return 'OUT-033-B';
 if(direct.some(s=>supportsField('preapproval_progress_question',s)))return 'OUT-012-C';
 if(direct.some(s=>supportsField('customer_payment_question',s)))return 'OUT-017-A';
 return direct.some(s=>supportsField('historical_customer_goal',s))?'OUT-058-A':'OUT-059-A';
}
export function hookSources(approachId:string,sources:ComposeSource[]){
 const matches=relevantSources(approachId,sources),primary=matches[0];if(!primary)return [];
 // Keep the unit condition and the separately recorded family/building fact
 // as separate clauses, without claiming approval or a verified property match.
 const unit=/spot approval|(?:unit|condo|building).*(?:approval|eligib)/i.test(primary.text);
 const connection=unit?sources.find(s=>s.id!==primary.id&&automaticEvidence(s)&&s.kind==='confirmed-transcript'&&/building|unit|condo/i.test(s.text)&&/daughter|son|family/i.test(s.text)):undefined;
 return connection?[primary,connection]:[primary];
}
