'use client';
import {createContext,useContext,useEffect,useRef} from 'react';

export const SuggestContext=createContext<((id:string)=>void)|null>(null);
export default function SuggestMessage({id,name}:{id?:string|number|null;name?:string}){
 const open=useContext(SuggestContext);
 if(!open||!id)return null;
 return <button type="button" className="suggestMessage" aria-haspopup="dialog" aria-label={name?'Suggest message for '+name:'Suggest message'} onClick={()=>open(String(id))}>Suggest message</button>;
}
// A list click identifies a record. The authorized lead endpoint supplies all evidence.
export function directTarget(id:string,owner:number,brokerId:number|null){
 return owner===brokerId&&owner>0&&/^[1-9]\d{0,19}$/.test(id)?{id}:null;
}
export function suggestionTarget(contacts:any[],brokerId:number|null,request:{id:string;owner:number}|null){
 if(!request||request.owner!==brokerId)return null;
 return contacts.find(c=>String(c.id)===request.id)??null;
}
export function MessageWindow({close,children}:{close:()=>void;children:React.ReactNode}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const el=ref.current!;el.showModal();return()=>el.close()},[]);
 const dismiss=()=>{
  if(ref.current?.querySelector('[data-unsaved-message="true"]')&&!window.confirm('This draft could not be saved. Close and lose unsaved edits?'))return;
  close();
 };
 return <dialog ref={ref} className="messageWindow" aria-label="Suggest message" onCancel={e=>{e.preventDefault();dismiss()}}>
  <header><strong>Suggest message</strong><button type="button" onClick={dismiss}>Back to workspace</button></header>
  {children}
 </dialog>
}
