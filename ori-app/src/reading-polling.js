export function waitForVisiblePage(page=document){
  if(!page.hidden)return Promise.resolve();
  return new Promise(resolve=>{
    const changed=()=>{if(!page.hidden){page.removeEventListener('visibilitychange',changed);resolve();}};
    page.addEventListener('visibilitychange',changed);
  });
}

export async function pollReadingStatus({getStatus,getFull,apply,isActive,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms)),visible=waitForVisiblePage,attempts=30}){
  for(let attempt=0;attempt<attempts;attempt++){
    await visible();if(!isActive())return;
    await wait(3000);await visible();if(!isActive())return;
    const result=await getStatus();
    if(result.error||!result.data||!isActive())return;
    const row=result.data;
    if(row.interpretation_status==='completed'){
      const full=await getFull();
      if(full.error||!isActive())return;
      const data=Array.isArray(full.data)?full.data[0]:full.data;
      if(data)apply(data);
      return;
    }
    apply(row);
    if(!['pending','processing'].includes(row.interpretation_status))return;
  }
}
