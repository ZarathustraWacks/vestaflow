import SuggestMessage from './SuggestMessage';
import {useMemo} from 'react';
import {hotList, overdueHotAction} from '@/lib/flow/hot-list';

const fubBase = (process.env.NEXT_PUBLIC_FUB_WEB_BASE_URL || 'https://app.followupboss.com/2/people/view').replace(/\/+$/, '');

type Props = {
  customers: any[];
  queue: any[];
  brokerId: number | null;
  onAction: (id: string) => void;
  onDetails: (lead: any) => void;
  loading: boolean;
};

export function HotList({customers, queue, brokerId, onAction, onDetails, loading}: Props) {
  const rows = useMemo(() => hotList(customers, queue, brokerId), [customers, queue, brokerId]);
  const now = Date.now();
  return <section className="hotRoster" aria-label="Hot List">
    <header><strong>{rows.length} active {rows.length === 1 ? 'lead' : 'leads'}</strong>
      <span>From appointment set through contract, including leads with no action due.</span>
    </header>
    {!rows.length && <p>No leads in Hot List stages for this broker.</p>}
    {rows.map(({lead,action}) => {
      const next = lead.nextAppointmentAt || lead.nextTaskAt;
      const late = action && overdueHotAction(action.lead, now);
      return <article key={lead.id}>
        <div><button className="hotName" disabled={loading} onClick={() => onDetails(lead)}>{lead.name}</button>
          <small>{lead.stage}</small>
          <a className="hotFub" href={`${fubBase}/${encodeURIComponent(String(lead.id))}`}
            target="_blank" rel="noopener noreferrer" aria-label={`Open ${lead.name} in FUB (new tab)`}>
            Open in FUB <span aria-hidden="true">↗</span>
          </a>
        </div>
        <div>{action ? <><strong className={late ? 'hotLate' : ''}>
          {late ? 'Overdue' : 'Due action'}</strong>
          <small>{action.recommendedAction}</small></> : <span>No action due</span>}
          {next && <small>{lead.nextAppointmentAt ? 'Appointment' : 'Task'} · {new Date(next).toLocaleString()}</small>}
        </div>
        <div className="hotTools"><SuggestMessage id={lead.id} name={lead.name}/>{action ? <button className="hotOpen" onClick={() => onAction(action.leadId)}>View action →</button>
          : <button className="hotOpen" disabled={loading} onClick={() => onDetails(lead)}>View details →</button>}</div>
      </article>;
    })}
  </section>;
}
