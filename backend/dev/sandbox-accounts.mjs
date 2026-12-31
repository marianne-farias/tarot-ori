// Fixed fictitious identities only, never real application accounts.
export const sandboxAccounts=Object.freeze({
 free:Object.freeze({id:'10000000-0000-4000-8000-000000000099',email:'free@example.test',name:'Teste mensal'}),
 semiannual:Object.freeze({id:'10000000-0000-4000-8000-000000000100',email:'semiannual@example.test',name:'Teste semestral'}),
 annual:Object.freeze({id:'10000000-0000-4000-8000-000000000101',email:'annual@example.test',name:'Teste anual'})
});
export function assertSandboxAccount(id){
 if(!Object.values(sandboxAccounts).some(account=>account.id===id))throw Error('Fictitious Sandbox account required');
 return id;
}
