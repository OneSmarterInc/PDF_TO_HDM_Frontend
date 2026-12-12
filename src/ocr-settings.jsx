import React, {useEffect, useRef, useState} from 'react';
import {jsonOptions, request} from './shared.jsx';
const settingsUrl = '/api/settings/ocr';

export default function OcrSettings({onReady}) {
 const keyInput = useRef(null);
 const [settings,setSettings] = useState(null);
 const [enabled,setEnabled] = useState(false);
 const [provider,setProvider] = useState('openai');
 const [error,setError] = useState('');
 const [dirty,setDirty] = useState(false);
 const [busy,setBusy] = useState(false);
 const [attempt,setAttempt] = useState(0);
 useEffect(()=>{
  const controller = new AbortController();
  request(settingsUrl,{signal:controller.signal}).then(next=>{
   setSettings(next);setEnabled(next.enabled);setProvider(next.provider||'openai');
  }).catch(failure=>{if(!controller.signal.aborted)setError(failure.status ? `Could not load AI options (${failure.status}). ${failure.message}` : 'Could not reach the server. Retry to load AI options.');});
  return ()=>controller.abort();
 },[attempt]);
 async function save(payload) {
  setBusy(true);setError('');
  try {
   const next=await request(settingsUrl,jsonOptions('PATCH',payload));
   setSettings(next);setEnabled(next.enabled);setDirty(false);
   if(keyInput.current)keyInput.current.value='';
  } catch(failure) {setError(failure.status?failure.message:'Could not connect. Please retry.');return false;}
  finally {setBusy(false);}
  return true;
 }
 async function toggle() {
  if(enabled) {
   if(settings?.enabled) {setEnabled(false);if(!await save({enabled:false}))setEnabled(true);}
   else {setEnabled(false);setError('');}
  } else {setEnabled(true);setError('');}
 }
 async function connect(event) {
  event.preventDefault();
  if(busy)return;
  const apiKey=keyInput.current.value.trim();
  await save({enabled:true,provider,...(apiKey?{apiKey}:{})});
 }
 const connected=settings?.enabled && !settings.needsReplacement && settings.provider===provider && !dirty;
 const usingDefault = settings?.canProcess !== false && !settings?.enabled;
 useEffect(()=>{onReady?.(Boolean(settings)&&!busy&&(enabled?connected:usingDefault));},[settings,busy,enabled,connected,usingDefault,onReady]);
 return <section className="ocr-settings" aria-label="AI processing">
  <div className="ocr-toggle-row">
   <label className="ocr-reader-option">
    <input type="checkbox" role="switch" name="useExternalOcr" checked={enabled} onChange={toggle} disabled={busy||!settings||!settings.available}/>
    Use my API key
   </label>
   <span className="muted" role="status">{busy?'Connecting…':!settings?'Loading…':enabled?(connected?'API key connected':'Not connected'):settings.canProcess===false?'API key required':'Tesseract + RapidOCR only'}</span>
  </div>
  {settings&&!enabled&&<p className="muted ocr-help">Tesseract and RapidOCR compare each field. Disagreements need review. No API model is used.</p>}
  {settings&&!settings.available&&<p className="muted ocr-help">API connections are unavailable. Ask your administrator to enable secure key storage.</p>}
  {settings?.canProcess===false&&!enabled&&<p className="muted ocr-help">{settings.needsReplacement?'Reconnect your API key to process PDFs.':'Connect a provider API key to process PDFs.'}</p>}
  {enabled&&<form className="ocr-connect-form" onSubmit={connect}>
   <div className="ocr-control"><label htmlFor="ocr-provider">Provider</label><select id="ocr-provider" name="ocrProvider" value={provider} disabled={busy} onChange={event=>{setProvider(event.target.value);if(keyInput.current)keyInput.current.value='';setError('');}}>
    <option value="openai">OpenAI</option><option value="claude">Claude</option><option value="gemini">Gemini</option>
   </select></div>
   <label htmlFor="ocr-api-key">API key<input ref={keyInput} id="ocr-api-key" name="ocrApiKey" type="password" placeholder={settings.hasKey&&settings.provider===provider?'Saved key · enter to replace':'Enter API key'} onChange={()=>setDirty(true)} autoComplete="off" spellCheck={false} maxLength={512} disabled={busy} required={!settings.hasKey||settings.provider!==provider||settings.needsReplacement}/></label>
   <button type="submit" className="primary" disabled={busy}>{busy?'Connecting…':'Connect'}</button>
   <small className="ocr-help">PDF field images go to your selected provider. Connect runs a small API check; provider charges may apply.</small>
  </form>}
  {error&&<p className="toast error" role="alert">{error} {!settings&&<button type="button" onClick={()=>{setError('');setAttempt(value=>value+1);}}>Retry</button>}</p>}
 </section>;
}
