'use client';
import {useState} from 'react';
import TranscriptFacts from '@/components/shilo/TranscriptFacts';
export default function CustomerFactsPage(){const [id,setId]=useState(''),[selected,setSelected]=useState('');return <main style={{maxWidth:1000,margin:'32px auto',padding:24}}><h1>Customer conversation details</h1><p>Shared evidence and confirmations in Flow and Cadence.</p><label>Vesta / FUB customer ID<input inputMode="numeric" value={id} onChange={e=>setId(e.target.value)}/></label><button disabled={!/^[1-9][0-9]{0,19}$/.test(id)} onClick={()=>setSelected(id)}>Open customer details</button>{selected&&<TranscriptFacts contactId={selected}/>}</main>}
