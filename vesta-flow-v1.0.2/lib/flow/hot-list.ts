import {policyStage} from '@/lib/policy/vesta';

const hotStages = new Set([
  'appointment set', 'appointment met', 'showing homes', 'listing agreement',
  'listing agreements', 'submitting offers', 'active listing', 'under contract',
]);

export const isHotStage = (stage: unknown) => hotStages.has(policyStage(stage));

export function overdueHotAction(lead: any, now: number) {
  if (!isHotStage(lead.stage)) return false;
  return lead.cadenceStatus === 'overdue' || lead.overdueTaskCount > 0 ||
    [lead.nextTaskAt, lead.nextAction?.nextAt, lead.nextActionAt].some(at => at && Date.parse(at) < now);
}

// The broker roster includes contacts with no due action. Only queue items can
// open the action controls, so holds and completed actions stay respected.
export function hotList(customers: any[], queue: any[], brokerId: number | null) {
  if (brokerId == null) return [];
  const due = new Map(queue.map((item, index) => [String(item.leadId), index]));
  const rank = (lead: any) => due.get(String(lead.id)) ?? Infinity;
  return customers.filter(lead => (lead.flowOwnerId ?? lead.assignedUserId) === brokerId && isHotStage(lead.stage))
    .sort((a,b) => rank(a) - rank(b) || String(a.name).localeCompare(String(b.name)))
    .map(lead => ({lead, action: queue[rank(lead)]}));
}
