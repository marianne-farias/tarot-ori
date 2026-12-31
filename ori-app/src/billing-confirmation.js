// Bounded confirmation checks; only server entitlement state grants access.
export async function pollBillingConfirmation({fetchStatus,isConfirmed,onStatus,shouldContinue=()=>true,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms)),attempts=12}){
 for(let attempt=0;attempt<attempts;attempt++){
  if(!shouldContinue())return false;
  try{
   const state=await fetchStatus();
   if(!shouldContinue())return false;
   const confirmed=isConfirmed(state);
   onStatus(state,confirmed);
   if(confirmed)return true;
  }catch{/* Preserve pending state; a transport failure never grants access. */}
  if(attempt+1<attempts)await wait(attempt<2?3000:10000);
 }
 return false;
}
