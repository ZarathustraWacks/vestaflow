import {ledger} from '@/lib/render/flow-ledger';

export interface MyListEntry {leadId:string;addedAt:string}
export const validCustomerId=(value:unknown):value is string=>typeof value==='string'&&/^[1-9][0-9]{0,19}$/.test(value);

export async function readMyList(brokerId:number):Promise<MyListEntry[]>{
 const result=await ledger<{ok:boolean;durable:boolean;brokerId:number;items:MyListEntry[]}>(`/my-list/${brokerId}`);
 if(result.durable!==true||result.brokerId!==brokerId||!Array.isArray(result.items)||result.items.some(item=>!validCustomerId(item?.leadId)||!Number.isFinite(Date.parse(item?.addedAt))))throw Error('My List could not be verified. Please try again.');
 if(new Set(result.items.map(item=>item.leadId)).size!==result.items.length)throw Error('My List contains duplicate memberships. Please try again.');
 return result.items;
}

export async function changeMyList(brokerId:number,leadId:string,action:'add'|'remove'){
 const result=await ledger<{ok:boolean;durable:boolean;brokerId:number;leadId:string;action:string}>(`/my-list/${brokerId}`,{leadId,action});
 if(result.durable!==true||result.brokerId!==brokerId||result.leadId!==leadId||result.action!==action)throw Error('Your My List change could not be verified. Refresh before trying again.');
}
