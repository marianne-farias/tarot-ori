const ranks=Object.freeze({ori_plus_monthly:1,ori_plus_semiannual:2,ori_plus_annual:3});
const rank=code=>Object.hasOwn(ranks,code)?ranks[code]:0;
export function highestSubscriptionPlan(grants=[]){
 return grants.reduce((best,grant)=>rank(grant.plan_code)>rank(best)?grant.plan_code:best,null);
}
export function isSubscriptionUpgrade(next,current){
 return rank(next)>0&&(!current||rank(current)>0&&rank(next)>rank(current));
}
