import {listFlowQueueEvents} from './queue-history';
import {flowEventIndex,latestOwnership} from './engine';
export async function canReadContact(id:string,owner:unknown,broker:number|null){
 if(!broker||!/^[1-9]\d*$/.test(id))return false;
 if(Number(owner)===broker)return true;
 const history=flowEventIndex(await listFlowQueueEvents()).get(id)||[];
 return Number(latestOwnership({assignedUserId:owner},history).id)===broker;
}
