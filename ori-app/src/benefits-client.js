export function createBenefitsClient({fetchSnapshot,ttl=30000,now=Date.now}) {
  let owner=null,items=null,error=null,pending=null,expires=0,generation=0;
  function clear(){owner=null;items=null;error=null;pending=null;expires=0;generation++;}
  return {
    clear,
    state(userId){if(owner!==userId)return {items:null,error:null,loading:false,stale:true};return {items,error,loading:Boolean(pending),stale:now()>=expires};},
    async load(userId,{force=false}={}){
      if(!userId){clear();return null;}
      if(owner!==userId){clear();owner=userId;}
      if(pending)return pending;
      if(!force&&items&&now()<expires)return items;
      const current=generation;error=null;
      pending=(async()=>{try{
        const result=await fetchSnapshot();if(result.error)throw result.error;
        if(!Array.isArray(result.data)||result.data.some(item=>!item?.productCode||typeof item.access?.allowed!=='boolean'))throw Error('invalid_benefits_snapshot');
        if(current===generation){items=result.data;expires=now()+ttl;}return result.data;
      }catch(cause){if(current===generation){error=cause;items=null;}return null;}
      finally{if(current===generation)pending=null;}})();return pending;
    }
  };
}
