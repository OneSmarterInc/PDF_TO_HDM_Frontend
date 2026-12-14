import React,{useEffect,useState} from 'react';
import {request,jsonOptions} from './shared.jsx';

export function collectIcns(doc){
 const groups=new Map();
 doc.pages.forEach((page,pi)=>(page.fields||[]).forEach((field,fi)=>{
  if(!['Claim reference number','ICN'].includes(field.label))return;
  if(doc.status!=='complete'&&!field.fieldReady)return;
  const value=field.value?.trim()||(!field.reviewed&&!field.blankConfirmed?field.rawValue:'')||'';
  const code=value.replace(/^\s*ICN[\s:#]*/i,'').replace(/\s/g,'').toUpperCase();
  if(!/^[A-Z0-9-]{5,30}$/.test(code)||!/\d/.test(code))return;
  if(!groups.has(code))groups.set(code,[]);
  groups.get(code).push({pi,fi,number:page.number,field,confirmed:Boolean(field.value?.trim()&&(field.reviewed||field.verification?.status==='passed'))});
 }));
 return groups;
}

export function useIcnCheck(doc){
 const groups=collectIcns(doc);
 const signature=JSON.stringify([doc.id,doc.status,doc.version,[...groups.keys()]]);
 const [response,setResponse]=useState(null);
 useEffect(()=>{
  const [id,,,icns]=JSON.parse(signature);
  if(!icns.length)return;
  const controller=new AbortController();
  let busy=false;
  async function check(){
   if(busy||document.hidden)return;
   busy=true;
   try{
    const {matches}=await request('/api/documents/'+id+'/icn-check',{...jsonOptions('POST',{icns}),signal:controller.signal});
    if(!Array.isArray(matches))throw Error();
    if(!controller.signal.aborted)setResponse({signature,matches});
   }catch{
    if(!controller.signal.aborted)setResponse(prev=>({signature,error:true,matches:prev?.signature===signature?prev.matches:[]}));
   }finally{busy=false;}
  }
  check();
  const timer=setInterval(check,30000);
  window.addEventListener('focus',check);
  return ()=>{controller.abort();clearInterval(timer);window.removeEventListener('focus',check);};
 },[signature]);
 const current=response?.signature===signature?response:null;
 const alerts=new Map();
 const rows=Array.from(groups,([code,occurrences])=>{
  const matches=(current?.matches||[]).filter(match=>match.icn===code);
  const confirmed=occurrences.filter(o=>o.confirmed).length;
  const duplicate=occurrences.length>1||matches.length>0;
  const definite=confirmed>1||(confirmed>0&&matches.some(m=>m.confirmed));
  const warning=duplicate?(definite?'Duplicate ICN detected':'Possible duplicate ICN'):'';
  if(duplicate)for(const o of occurrences)alerts.set(o.pi+':'+o.fi,o.confirmed?warning:'Possible duplicate ICN');
  return {code,occurrences,matches,warning};
 });
 return {rows,alerts,pending:!current,error:current?.error};
}

export function IcnSummary({check,onSelect}){
 if(!check.rows.length)return null;
 return <section className="icn-summary" aria-label="Claim identifiers" aria-live="polite">
  {check.rows.map(({code,occurrences,matches,warning})=><div key={code} className={warning?'icn-entry icn-warning':'icn-entry'}>
   <strong>ICN {code}</strong>
   {warning&&<strong>{warning}</strong>}
   {occurrences.length>1&&<span>{occurrences.length} times in this PDF</span>}
   {occurrences.map(o=><button type="button" key={o.pi+':'+o.fi} onClick={()=>onSelect(o)}>Page {o.number}{!o.confirmed?' · Verify ICN':''}</button>)}
   {matches.map(m=><a key={m.document_id+':'+m.page_number} href={'/portal?document='+encodeURIComponent(m.document_id)} target="_blank" rel="noopener noreferrer">{m.name} · Page {m.page_number}{!m.confirmed?' · Verify ICN':''}</a>)}
  </div>)}
  {check.pending&&<small>Checking other PDFs…</small>}
  {check.error&&<small role="alert">Couldn’t check other PDFs. Retrying automatically.</small>}
 </section>;
}
