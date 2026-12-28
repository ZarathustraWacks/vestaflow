'use client';
import SuggestMessage from './SuggestMessage';
import {useEffect,useState} from 'react';
import type {MyListState} from './useMyList';
import styles from './MyListWorkspace.module.css';

export function AddToMyList({customerId,list}:{customerId:string;list:MyListState}){
 const saved=list.ids.has(customerId),busy=list.pending.has(customerId);
 return <button type="button" className={styles.addButton} disabled={saved||busy||list.status!=='ready'} onClick={()=>void list.change(customerId,'add')} aria-label={saved?'Already in My List':'Add customer to My List'}>{busy?'Saving…':saved?'In My List':'Add to My List'}</button>;
}

export default function MyListWorkspace({customers,brokerId,brokerName,list}:{customers:any[];brokerId:number|null;brokerName:string;list:MyListState}){
 const [search,setSearch]=useState(''),[adding,setAdding]=useState(false),[page,setPage]=useState(1);
 useEffect(()=>{setSearch('');setAdding(false);setPage(1)},[brokerId]);
 const owned=customers.filter(customer=>Number(customer.assignedUserId)===brokerId);
 const byId=new Map(owned.map(customer=>[String(customer.id),customer]));
 const query=search.trim().toLowerCase();
 const candidates=owned.filter(customer=>!list.ids.has(String(customer.id))&&query&&[customer.name,...(customer.emails||[]),...(customer.phones||[])].join(' ').toLowerCase().includes(query)).slice(0,25);
 const fubBase=process.env.NEXT_PUBLIC_FUB_WEB_BASE_URL||'https://app.followupboss.com/2/people/view';
 return <section className={styles.workspace} aria-label="My List">
  <div className={styles.intro}><div><span className="eyebrow">YOUR SAVED CUSTOMERS</span><h2>{brokerName?`${brokerName}’s My List`:'My List'}</h2><p>Keep the customers you want close at hand.</p></div><div className={styles.tools}><button onClick={()=>void list.refresh()} disabled={list.pending.size>0||list.status==='loading'}>Refresh list</button><button onClick={()=>setAdding(!adding)} aria-expanded={adding}>Add a customer</button></div></div>
  {list.error&&<div className={styles.error} role="alert">{list.error} <button onClick={()=>void list.refresh()} disabled={list.pending.size>0}>Try again</button></div>}
  {adding&&<section className={styles.searchPanel} aria-label="Add a customer"><label htmlFor="my-list-search">Find one of your customers</label><input id="my-list-search" type="search" value={search} onChange={event=>setSearch(event.target.value)} placeholder="Search by name, phone or email" autoFocus/>{!query?<p>Start typing to find a customer to add.</p>:<div className={styles.searchResults}>{candidates.map(customer=><div className={styles.result} key={String(customer.id)}><div><b>{customer.name}</b><small>{customer.stage} · {customer.phones?.[0]||customer.emails?.[0]||'No contact details'}</small></div><AddToMyList customerId={String(customer.id)} list={list}/></div>)}{!candidates.length&&<p>No matching customers to add.</p>}</div>}</section>}
  {list.status==='loading'&&<p role="status">Loading My List…</p>}
  {list.status==='ready'&&!list.items.length&&<div className={styles.empty}><h3>Your list is ready for its first customer</h3><p>Use “Add a customer” above, or add someone while browsing Customers.</p><button onClick={()=>setAdding(true)}>Add a customer</button></div>}
  {!!list.items.length&&<><p className={styles.count}>{list.items.length} saved {list.items.length===1?'customer':'customers'}</p><div className={styles.cards}>{list.items.slice(0,page*50).map(entry=>{const customer=byId.get(entry.leadId);return <article className={styles.card} key={entry.leadId}><div>{customer?<><SuggestMessage id={entry.leadId} name={customer.name}/><h3><a href={`${fubBase}/${entry.leadId}`} target="_blank" rel="noreferrer">{customer.name} ↗</a></h3><p>{customer.stage} · {customer.source}</p><b className={styles.next}>{customer.nextAppointmentAt?'Appointment · '+new Date(customer.nextAppointmentAt).toLocaleDateString():customer.nextActionAt?'Next step · '+new Date(customer.nextActionAt).toLocaleDateString():customer.cadenceLabel||'No next step visible'}</b><small>{customer.phones?.[0]||customer.emails?.[0]||'No contact details visible'}</small></>:<><h3>Customer unavailable</h3><p>This customer may have been reassigned or is no longer visible.</p></>}</div><button type="button" onClick={()=>void list.change(entry.leadId,'remove')} disabled={list.status!=='ready'||list.pending.has(entry.leadId)} aria-label={`Remove ${customer?.name||'customer'} from My List`}>{list.pending.has(entry.leadId)?'Removing…':'Remove'}</button></article>})}</div>{list.items.length>page*50&&<button className={styles.more} onClick={()=>setPage(page+1)}>Show more customers</button>}</>}
 </section>;
}
