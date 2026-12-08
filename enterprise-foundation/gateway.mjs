// Server-side reference policy core. No network calls or credentials.
import { randomUUID } from 'node:crypto';
export function createGateway({agents=[],audit,authorize}={}) {
 if(typeof audit!=='function'||typeof authorize!=='function') throw new Error('Trusted authorization and audit sinks required');
 const registry=new Map();
 for(const agent of agents){
  if(typeof agent.id!=='string'||registry.has(agent.id)||typeof agent.run!=='function'||!Array.isArray(agent.capabilities)) throw new Error('Invalid agent');
  registry.set(agent.id,{run:agent.run,capabilities:new Set(agent.capabilities)});
 }
 return Object.freeze({async dispatch({principal,agentId,capability,input,approvalId}={}){
  const id=randomUUID();
  const record={id,agentId,capability};
  const agent=registry.get(agentId);
  if(!agent||!agent.capabilities.has(capability)||!principal){
   await audit({...record,status:'denied'}); throw new Error('Denied');
  }
  // Authorization must validate a server-derived principal and consume any required one-time approval.
  if(await authorize({principal,agentId,capability,input,approvalId,id})!==true){
   await audit({...record,status:'denied'}); throw new Error('Denied');
  }
  await audit({...record,status:'authorized'});
  try{
   const output=await agent.run({capability,input,requestId:id});
   await audit({...record,status:'completed'});
   return {id,output};
  }catch{
   await audit({...record,status:'execution_uncertain'});
   throw new Error('Execution failed or outcome uncertain; do not automatically retry');
  }
 }});
}
