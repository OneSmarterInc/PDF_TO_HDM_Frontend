import {readerText} from './reader-text.js';
import React,{useEffect,useRef,useState} from 'react';
import {request,jsonOptions,Modal,Icon} from './shared.jsx';

const names={openai:'OpenAI',claude:'Claude',gemini:'Gemini'};
const pending=state=>['preparing','queued','running'].includes(state?.status);
export function useManualAi(documentId){
 const [checks,setChecks]=useState({}),[target,setTarget]=useState(null);
 const [connection,setConnection]=useState(null);
 const active=Object.entries(checks).filter(([,s])=>pending(s)).map(([key,s])=>[key,s.id]);
 const activeKey=JSON.stringify(active);
 useEffect(()=>{
  const controller=new AbortController();let timer;
  async function poll(){
   await Promise.all(JSON.parse(activeKey).map(async([key,id])=>{
    try{
     const state=await request('/api/ai/checks/'+id,{signal:AbortSignal.any([controller.signal,AbortSignal.timeout(15000)])});
     if(!controller.signal.aborted)setChecks(old=>old[key]?.id===id?{...old,[key]:state}:old);
    }catch(error){
     if(!controller.signal.aborted)setChecks(old=>old[key]?.id===id?{...old,[key]:{...old[key],...(error.status===404?{status:'error',error:error.message}:{pollError:'AI progress unavailable. Retrying…'})}}:old);
    }
   }));
   if(!controller.signal.aborted)timer=setTimeout(poll,2000);
  }
  if(JSON.parse(activeKey).length)void poll();
  return()=>{controller.abort();clearTimeout(timer);};
 },[activeKey]);
 async function start(method,connected){
  const state=await request('/api/ai/checks',{...jsonOptions('POST',{documentId,page:target.pi,field:target.fi,method,...(connected?{connection:connected.connection,provider:connected.method}:{})}),signal:AbortSignal.timeout(15000)});
  setChecks(old=>({...old,[target.pi+':'+target.fi]:state}));setTarget(null);
 }
 async function cancel(key){
  const state=checks[key];
  try{const result=await request('/api/ai/checks/'+state.id,{method:'DELETE',signal:AbortSignal.timeout(15000)});setChecks(old=>({...old,[key]:result}));}
  catch(error){setChecks(old=>({...old,[key]:{...old[key],pollError:error.message}}));}
 }
 return {checks,target,setTarget,start,cancel,connection,setConnection};
}

export function AiDialog({ai}){
 const [method,setMethod]=useState(null),[provider,setProvider]=useState(ai.connection?.method||'gemini');
 const [key,setKey]=useState(''),[visible,setVisible]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[options,setOptions]=useState(null);
 const lock=useRef(false);
 useEffect(()=>{const c=new AbortController();request('/api/ai/options',{signal:c.signal}).then(next=>{setOptions(next);if('savedConnection' in next){ai.setConnection(next.savedConnection);if(next.savedConnection)setProvider(next.savedConnection.method);}}).catch(e=>{if(!c.signal.aborted)setError(e.message);});return()=>c.abort();},[]);
 async function startLocal(){
  if(lock.current)return;lock.current=true;setBusy(true);setError('');setMethod('local');
  try{await ai.start('local');}catch(e){setError(e.message);}finally{lock.current=false;setBusy(false);}
 }
 async function connect(event){
  event.preventDefault();if(lock.current)return;lock.current=true;setBusy(true);setError('');
  try{
   let connected=ai.connection;
   if(key.trim()||connected?.method!==provider){
    connected=await request('/api/ai/connections',{...jsonOptions('POST',{provider,apiKey:key.trim()}),signal:AbortSignal.timeout(20000)});
    ai.setConnection(connected);setKey('');setVisible(false);
   }
   await ai.start('api',connected);
  }catch(e){setError(e.message);}finally{lock.current=false;setBusy(false);}
 }
 return <Modal labelledBy="ai-check-title" onClose={()=>{if(!busy)ai.setTarget(null);}} className="ai-check-dialog">
  <h2 id="ai-check-title">Check {ai.target.label} with AI</h2>
  <p className="ai-dialog-intro">Read the original field image with AI, then review the result beneath the field.</p>
  <div className="ai-method-options" role="group" aria-label="AI checking method"><button type="button" aria-pressed={method==='api'} disabled={busy||!options||options.externalAllowed===false||options.keyStorageAvailable===false} onClick={()=>setMethod('api')}>API provider</button><button type="button" aria-pressed={method==='local'} disabled={busy||!options?.localAvailable} onClick={startLocal}>Server model</button></div>
  {options?.externalAllowed===false?<p className="muted">External AI is disabled by your administrator.</p>:options?.keyStorageAvailable===false&&<p className="muted">Secure API-key storage is not configured. Ask your administrator to enable it.</p>}
  {options?.needsReplacement&&<p className="muted">Your saved key cannot be read. Please reconnect it.</p>}
  {ai.connection?.saved&&<p className="ai-saved-connection" role="status">Connected to {names[ai.connection.method]} for your account. <button type="button" disabled={busy} onClick={async()=>{setBusy(true);setError('');try{await request('/api/ai/connections',{method:'DELETE',signal:AbortSignal.timeout(15000)});ai.setConnection(null);setKey('');setVisible(false);}catch(e){setError(e.message);}finally{setBusy(false);}}}>Disconnect API</button></p>}
  {options&&!options.localAvailable&&<p className="muted">Server model is not configured on this server.</p>}
  {options?.externalAllowed!==false&&method==='api'&&<form onSubmit={connect}>
   <div className="ai-input-group"><label htmlFor="manual-ai-provider">Provider</label><select id="manual-ai-provider" disabled={busy} value={provider} onChange={e=>{setProvider(e.target.value);setKey('');setVisible(false);}}>{Object.entries(names).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></div>
   <div className="ai-input-group"><label htmlFor="manual-ai-key">API key</label><div className="password-control"><input id="manual-ai-key" type={visible?'text':'password'} value={key} onChange={e=>setKey(e.target.value)} autoComplete="off" spellCheck={false} maxLength={512} disabled={busy} required={ai.connection?.method!==provider} placeholder={ai.connection?.method===provider?'Saved for your account · enter to replace':'Enter API key'}/><button type="button" className="password-toggle" aria-label={visible?'Hide API key':'Show API key'} aria-pressed={visible} onClick={()=>setVisible(v=>!v)}><Icon name={visible?'eye-off':'eye'}/></button></div></div>
   <p className="muted">Only this field image is sent to the selected provider. Your key is encrypted and saved for your account, not in browser storage. Provider charges may apply.</p>
   <button type="submit" className="primary" disabled={busy}>{busy?'Connecting and starting…':ai.connection?.method===provider&&!key?'Check with connected API':'Connect and check'}</button>
  </form>}
  {busy&&method==='local'&&<p role="status">Starting server model check…</p>}
  {error&&<p role="alert" className="toast error">{error}</p>}
  <div className="ai-dialog-footer"><button type="button" disabled={busy} onClick={()=>ai.setTarget(null)}>Close</button></div>
 </Modal>;
}

export function AiFieldCheck({state,field,disabled,onOpen,onCancel,onUse}){
 const running=pending(state),result=state?.result;
 const method=names[state?.method]||readerText(state?.method);
 const hasAiReading=(state?.status==='complete'&&result?.state==='read')||
  field.ocrComparison?.readings?.some(reading=>reading.state==='read'&&/^(?:API model(?:\s|\()|OvisOCR3$|Server model(?:\s|$)|AI reader$)/.test(reading.reader||''));
 return <div className="field-ai-check">
  {!hasAiReading&&<button type="button" className="text-button" disabled={disabled||running} onClick={onOpen} aria-label={'Check '+field.label+' with AI'}>Check with AI</button>}
  {running&&<div className="ai-check-progress" role="status"><span className="ai-check-spinner" aria-hidden="true"/>{readerText(state.pollError)||`${state.status==='running'?'Checking':'Queued to check'} using ${method}…`} <button type="button" onClick={onCancel}>Cancel AI check</button></div>}
  {state?.status==='complete'&&<div className="ai-check-result" role="status"><strong>{method}</strong>: {result?.state==='read'?(result.text||'Blank'):result?.state==='unreadable'?'Could not read this field reliably':`Unavailable${result?.error?' ('+readerText(result.error)+')':''}. Retry the check.`}
   {result?.state==='read'&&<><p className="muted">{result.originalValue!==(field.value||'')?'The field changed after this check started. Review before using this result.':result.matches?'Matches the value at the time of checking.':'Different from the value at the time of checking. Review against the PDF.'}</p><button type="button" disabled={disabled} onClick={()=>onUse(result.text)}>Use this reading</button></>}
  </div>}
  {['error','cancelled'].includes(state?.status)&&<p role="status">{readerText(state.error)||'AI check cancelled.'}</p>}
 </div>;
}
