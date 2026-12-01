'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import type {MyListEntry} from '@/lib/flow/my-list';

export function useMyList(brokerId:number|null){
 const [snapshot,setSnapshot]=useState<{brokerId:number|null;items:MyListEntry[];status:'loading'|'ready'|'error';error:string}>({brokerId:null,items:[],status:'loading',error:''});
 const [pending,setPending]=useState<Set<string>>(new Set());
 const scope=useRef(brokerId),inFlight=useRef(new Set<string>()),sequence=useRef(0);
 scope.current=brokerId;
 const refresh=useCallback(async()=>{
  if(inFlight.current.size)return;
  const version=++sequence.current;
  if(brokerId===null){setSnapshot({brokerId,items:[],status:'error',error:'Select a broker to open My List.'});return}
  setSnapshot(old=>({brokerId,items:old.brokerId===brokerId?old.items:[],status:'loading',error:''}));
  try{
   const response=await fetch(`/api/flow/my-list?brokerId=${brokerId}`,{cache:'no-store',signal:AbortSignal.timeout(20000)}),result=await response.json();
   if(version!==sequence.current||scope.current!==brokerId)return;
   if(!response.ok||!result.ok||result.brokerId!==brokerId||!Array.isArray(result.items))throw Error(result.error||'My List could not load.');
   setSnapshot({brokerId,items:result.items,status:'ready',error:''});
  }catch(error){if(version===sequence.current&&scope.current===brokerId)setSnapshot(old=>({...old,status:'error',error:error instanceof Error?error.message:'My List could not load.'}))}
 },[brokerId]);
 useEffect(()=>{inFlight.current.clear();setPending(new Set());void refresh();return()=>{sequence.current++}},[refresh]);
 const change=async(leadId:string,action:'add'|'remove')=>{
  if(brokerId===null||snapshot.brokerId!==brokerId||snapshot.status!=='ready'||inFlight.current.has(leadId))return;
  const version=sequence.current;const key=`${brokerId}:${leadId}`;inFlight.current.add(leadId);setPending(new Set(inFlight.current));
  try{
   const response=await fetch(`/api/flow/my-list?brokerId=${brokerId}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({leadId,action}),signal:AbortSignal.timeout(20000)}),result=await response.json();
   if(scope.current!==brokerId||sequence.current!==version)return;
   if(!response.ok||!result.ok||result.durable!==true||result.brokerId!==brokerId||result.leadId!==leadId||result.action!==action)throw Error(result.error||'Your list change could not be confirmed.');
   setSnapshot(old=>old.brokerId!==brokerId?old:{...old,error:'',items:action==='remove'?old.items.filter(item=>item.leadId!==leadId):old.items.some(item=>item.leadId===leadId)?old.items:[{leadId,addedAt:new Date().toISOString()},...old.items]});
  }catch(error){if(scope.current===brokerId&&sequence.current===version)setSnapshot(old=>({...old,status:'error',error:error instanceof Error?error.message:'Your list change could not be confirmed. Refresh before retrying.'}))}
  finally{if(sequence.current===version&&scope.current===brokerId&&key===`${scope.current}:${leadId}`){inFlight.current.delete(leadId);setPending(new Set(inFlight.current))}}
 };
 const visible=snapshot.brokerId===brokerId?snapshot:{brokerId,items:[],status:'loading' as const,error:''};
 return {...visible,pending,refresh,change,ids:new Set(visible.items.map(item=>item.leadId))};
}
export type MyListState=ReturnType<typeof useMyList>;
