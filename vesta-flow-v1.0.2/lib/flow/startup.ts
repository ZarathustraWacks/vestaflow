// The first frame is read-only. Only the final frame may replace a full queue.
export function streamStartup(result:any){
 const encoder=new TextEncoder();
 let sent=false;
 return new Response(new ReadableStream({
  async pull(controller){
   if(!sent){
    sent=true;
    const {brokerId,brokers,queue,total}=result;
    controller.enqueue(encoder.encode(JSON.stringify({brokerId,brokers,queue:queue.slice(0,3),total})+'\n'));
    return;
   }
   await new Promise(resolve=>setTimeout(resolve,0));
   controller.enqueue(encoder.encode(JSON.stringify(result)));
   controller.close();
  }
 }),{headers:{'Content-Type':'application/x-ndjson','Cache-Control':'private, no-store, no-transform'}});
}
export async function readStartup(response:Response,preview:(frame:any)=>void){
 if(!response.ok||!response.body||!response.headers.get('content-type')?.includes('application/x-ndjson'))return response.json();
 const reader=response.body.getReader(),decoder=new TextDecoder();
 let frame:any=null,buffer='';
 try{
  for(;;){
   const {done,value}=await reader.read();
   if(done)break;
   buffer+=decoder.decode(value,{stream:true});
   if(!frame){
    const i=buffer.indexOf('\n');
    if(i<0)continue;
    frame=JSON.parse(buffer.slice(0,i));buffer=buffer.slice(i+1);
    if(frame.queue.length)preview(frame);
   }
  }
  const full=JSON.parse(buffer+decoder.decode());
  if(!frame||!full.ok||full.brokerId!==frame.brokerId||full.queue.length!==frame.total)throw Error('Incomplete Flow response');
  return full;
 }finally{reader.releaseLock()}
}
