// Offline inventory helper: reports algorithm declarations, never key material.
const legacy=new Set(['RSA','ECDSA','ECDH','X25519','Ed25519','DH','DSA']);
const pq=new Set(['ML-KEM-512','ML-KEM-768','ML-KEM-1024','ML-DSA-44','ML-DSA-65','ML-DSA-87','SLH-DSA']);
export function assessInventory(entries){
 if(!Array.isArray(entries))throw Error('Inventory required');
 return entries.map(({component,algorithm,evidence})=>{
 if(typeof component!=='string'||typeof algorithm!=='string')throw Error('Invalid inventory entry');
 return {component,algorithm,status:!evidence?'unverified':legacy.has(algorithm)?'migration-review':pq.has(algorithm)?'pqc-declared-review-required':'manual-review'};
 });
}
// Declarations alone never certify a deployment.
