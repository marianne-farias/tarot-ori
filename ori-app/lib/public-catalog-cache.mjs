import {createHash} from 'node:crypto';

// Only public editorial fields are allowed in the shared cache.
function publicCard(row){
  const attributes=row.cultural_attributes||{};
  return Object.fromEntries([
    ...['card_id','number','official_name','cycle','editorial_title','keywords','force_text','reversed_text','art_path'].map(key=>[key,row[key]]),
    ['cultural_attributes',Object.fromEntries(['group','group_name','reflection_question','practice'].map(key=>[key,attributes[key]]))]
  ]);
}

export function createPublicCatalogCache({loadVersion,loadCards,now=Date.now,versionTtlMs=60000,contentTtlMs=300000}){
  let cached=null,versionId=null,checkAt=0,refreshAt=0,inflight=null;
  async function refresh(){
    const version=await loadVersion();
    if(cached&&version?.id===versionId&&now()<refreshAt){checkAt=now()+versionTtlMs;return cached;}
    const cards=version?await loadCards(version.id):[];
    const body=JSON.stringify({version:version?{id:version.id,version:version.version,status:version.status,published_at:version.published_at}:null,cards:cards.map(publicCard)});
    cached={body,etag:`"${createHash('sha256').update(body).digest('hex')}"`};
    versionId=version?.id||null;checkAt=now()+versionTtlMs;refreshAt=now()+contentTtlMs;
    return cached;
  }
  return {async get(){
    if(cached&&now()<checkAt)return cached;
    if(!inflight)inflight=refresh().finally(()=>{inflight=null;});
    return inflight;
  }};
}
