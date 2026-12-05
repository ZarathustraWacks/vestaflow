export type WordingRule={id:string;revision:number;find:string;replace:string;scope:{channel:'sms'|'email';pathId:string;outcomeId:string;techniqueId:string};reusableLanguageOnly:true};
export type MessageRuleSet={revision:string;rules:WordingRule[]};
export function applyMessageRule(body:string,context:{channel:string;pathId:string;outcomeId:string;messageRuleSet?:MessageRuleSet},techniqueId=''){
 const set=context.messageRuleSet;const metadata={baseBody:body,version:set?.revision||'base',appliedRuleIds:[] as string[]};
 for(const rule of [...(set?.rules||[])].sort((a,b)=>a.id.localeCompare(b.id))){
  if(rule.reusableLanguageOnly!==true||!rule.find||!rule.replace||rule.find===rule.replace||[rule.find,rule.replace].some(x=>/[\d@{}<>]|https?:\/\/|www\./i.test(x)))continue;
  if(rule.scope.channel!==context.channel||rule.scope.pathId!==context.pathId||rule.scope.outcomeId!==context.outcomeId||rule.scope.techniqueId!==techniqueId)continue;
  if(body.split(rule.find).length!==2)continue;
  const updated=body.replace(rule.find,rule.replace);if(updated.length>1800)continue;
  // A published rule is tested alone. Never combine untested replacements.
  return {body:updated,improvement:{...metadata,appliedRuleIds:[rule.id]}};
 }
 return {body,improvement:metadata};
}
