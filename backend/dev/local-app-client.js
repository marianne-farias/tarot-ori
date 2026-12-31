// Served ONLY by local-app.mjs. Never imported by the deployed application.
const user={id:'10000000-0000-4000-8000-000000000001',email:'subscriber@example.test',email_confirmed_at:'2027-01-01T12:00Z'};
const session={user,access_token:'local-only-no-external-access',expires_at:4102444800};
async function request(body){try{const response=await fetch('/__local/db',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});return await response.json();}catch{return {data:null,error:{message:'Banco local indisponível'}};}}
export function createClient(){return {
 auth:{getSession:async()=>({data:{session},error:null}),getUser:async()=>({data:{user},error:null}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),signOut:async()=>({error:{message:'Use apenas a conta fictícia deste ambiente local.'}})},
 rpc:(name,args={})=>request({rpc:name,args}),
 from(table){const query={table,filters:[],single:false,limit:50,orders:[]};const builder={
  select(){return builder;},eq(column,value){query.filters.push({column,value,op:'eq'});return builder;},
  is(column,value){query.filters.push({column,value,op:'is'});return builder;},
  order(column,options={}){query.orders.push({column,asc:options.ascending!==false});return builder;},
  limit(value){query.limit=value;return builder;},maybeSingle(){query.single=true;return builder;},
  then(resolve,reject){return request(query).then(resolve,reject);}
 };return builder;}
};}
