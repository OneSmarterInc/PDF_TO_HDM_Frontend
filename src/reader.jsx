import {IcnSummary,useIcnCheck} from './icn.jsx';
import {expandPreview,mergeDocumentSnapshot,requireCorrectionFields} from './document-recovery.js';
import {useManualAi,AiDialog,AiFieldCheck} from './manual-ai.jsx';
import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {apiFetch,request,jsonOptions,useSession,Icon,Modal} from './shared.jsx';
import PdfViewer from './pdf-viewer.jsx';
import Batch, {batchHref} from './batch.jsx';
import {formatFieldDate} from './date-format.js';
import {createProgressPolling,documentProgress,fieldProgressDisplay} from './progress-polling.js';
const ellipsisIcon='/icons/ellipsis.svg';
const switchIcon='/icons/repeat-2.svg';
const undoIcon='/icons/undo-2.svg';

const needsReview=f=>!f.verificationPending&&!f.manuallyConfirmed&&(f.verification?f.verification.status==='attention':!f.value&&!f.reviewed);
function Highlight({text='',query=''}){if(!query.trim())return text;const result=[],lower=text.toLowerCase(),q=query.trim().toLowerCase();let start=0,index;while((index=lower.indexOf(q,start))>=0){result.push(text.slice(start,index),<mark key={index}>{text.slice(index,index+q.length)}</mark>);start=index+q.length;}result.push(text.slice(start));return result;}
function FileInput({id,label,onFile,primary=false,disabled=false,multiple=false}){
 return <label className={(primary?'primary ':'')+'file-button'}><Icon name="upload" size={16}/>{label}
  <input id={id} type="file" aria-label={label} accept="application/pdf,.pdf" disabled={disabled} multiple={multiple}
   onChange={event=>{
    const files=Array.from(event.target.files);
    event.target.value='';
    onFile(multiple ? files : files[0]);
   }}/></label>;
}
function Welcome({onFiles}){
 const [drag,setDrag]=useState(false);
 return <section id="welcome"><h1>Upload PDFs</h1>
  <p className="intro">Extract claims and payment details, then review them beside the original PDF.</p>
  <p className="muted">Tesseract and RapidOCR extract and compare your fields. Use Check with AI on an extracted field when needed.</p>
  <div id="dropzone" className={'upload'+(drag?' drag':'')} onDragOver={event=>{event.preventDefault();setDrag(true);}}
   onDragLeave={()=>setDrag(false)} onDrop={event=>{event.preventDefault();setDrag(false);onFiles(Array.from(event.dataTransfer.files));}}>
   <div className="file-icon"><Icon name="files" size={24}/></div>
   <h2>Drop one or more PDFs here</h2><p>or select files from your computer</p>
   <FileInput id="file" label="Choose PDFs" primary multiple onFile={onFiles}/>
   <small>Up to 30 MB and 30 pages per PDF · English OCR</small>
  </div>
  <p className="privacy">Files are subject to your organisation’s retention policy. If you choose an API provider in Check with AI, only the selected field image is sent to that provider.</p>
 </section>;
}
function Confirmation({file,onFile,onProcess,onCancel}){const [url,setUrl]=useState('');useEffect(()=>{const value=URL.createObjectURL(file);setUrl(value);return()=>URL.revokeObjectURL(value);},[file]);return <section id="confirmation" aria-labelledby="confirm-title"><div className="eyebrow">CHECK YOUR DOCUMENT</div><h1 id="confirm-title">Confirm your PDF</h1><p className="muted">Review the selected document below. Extraction starts only when you confirm.</p><div className="confirmation-file"><strong id="confirm-name">{file.name}</strong><span id="confirm-size">{(file.size/1024/1024).toFixed(2)} MB</span><a id="confirm-open" href={url||undefined} target="_blank" rel="noopener">Open PDF in a new tab ↗</a></div><iframe id="confirm-preview" src={url||undefined} title="Selected PDF preview"/><p className="muted">If the preview is unavailable, use Open PDF above to check your document.</p><div className="processing-actions"><button id="confirm-process" className="primary" autoFocus onClick={()=>onProcess(file)}>Confirm and process</button><FileInput id="confirm-file" label="Choose a different PDF" onFile={onFile}/><button id="confirm-back" onClick={onCancel}>Cancel</button></div></section>;}
function Processing({job,started,lastChange,statusUnavailable,onCancel,onReplace,onRetry}){
 const [now,setNow]=useState(Date.now());
 useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[]);
 const failed=job.status==='error',queued=job.status==='queued';
 const seconds=Math.max(0,Math.floor((now-(Date.parse(job.created_at)||started))/1000));
 const phaseDisplay=fieldProgressDisplay(job);
 const verifying=job.verifyTotal&&job.message?.startsWith('Zooming');
 const modelReading=job.verifyTotal&&job.message?.match(/^Reading the field crops with (.+)…$/)?.[1];
 const fieldProgress=(verifying||modelReading)?(job.verified||0)/job.verifyTotal:0;
 const value=modelReading?95+4*fieldProgress:verifying?70+25*fieldProgress:job.total?Math.min(95,10+(job.completed||0)/job.total*60+(job.pageProgress||0)/100*20/job.total):undefined;
 const progressLabel=modelReading?`${modelReading} reading fields: ${job.verified||0} of ${job.verifyTotal}`:verifying?`Checking extracted fields: ${job.verified||0} of ${job.verifyTotal}`:job.message;
 return <section id="processing" aria-labelledby="processing-name">
  <div className="spinner" aria-hidden="true" hidden={failed||statusUnavailable}/>
  <div className="eyebrow">{statusUnavailable?'PROGRESS UNAVAILABLE':failed?'DOCUMENT PROCESSING FAILED':queued?'IN THE PROCESSING QUEUE':phaseDisplay?.title||(job.id?'READING YOUR DOCUMENT':'UPLOADING YOUR PDF')}</div>
  <h1 id="processing-name">{job.name||'Document progress'}</h1>
  <p id="progress-label" role="status">{statusUnavailable?'Cannot confirm processing progress. Retrying automatically; your last received results are kept.':failed?job.message:phaseDisplay?.label||progressLabel}</p>
  <progress id="progress" hidden={failed||statusUnavailable} aria-label={phaseDisplay?.title||'Document processing progress'} max="100" value={phaseDisplay?phaseDisplay.value:value}/>
  {!failed&&<p className="muted"><span id="elapsed">{Math.floor(seconds/60)}m {seconds%60}s elapsed</span> · {statusUnavailable?'Last known status unavailable':job.id?'Processing on this server':'Keep this page open until the upload finishes.'}</p>}
  {job.id&&!failed&&<p className="muted">You can keep using the portal and reopen this PDF from My documents.</p>}
  <p id="slow-note" className="notice" hidden={failed||statusUnavailable||now-lastChange<45000}>This step is taking longer than usual.</p>
  <div className="processing-actions">
   {job.id&&<a id="background-job" className="primary" href="/documents">{failed?'Back to My documents':'Continue in background'}</a>}
   <FileInput id="replace-file" label="Use another PDF" disabled={!job.id} onFile={onReplace}/>
   <button id="cancel-job" disabled={!job.id} onClick={onCancel}>{failed?'Remove failed upload':'Cancel processing'}</button>
   <button id="retry-job" hidden={!statusUnavailable} className="text-button" onClick={onRetry}>Retry status</button>
  </div>
 </section>;
}
export default function Reader(){
 const {confirm}=useSession(),[stage,setStage]=useState('welcome'),[pending,setPending]=useState(null),[doc,setDoc]=useState(null),[error,setError]=useState(''),[started,setStarted]=useState(Date.now()),[lastChange,setLastChange]=useState(Date.now());
 const [duplicate,setDuplicate] = useState(null);
 const [batch,setBatch] = useState(()=>new URLSearchParams(location.search).get('batch'));
 const [batchFiles,setBatchFiles] = useState([]);
 const [statusUnavailable,setStatusUnavailable] = useState(false);
 const active=useRef(null),timer=useRef(null),alive=useRef(true),uploading=useRef(false),pollAttempt=useRef(0);
 const partialSnapshot=useRef(null),latestDocument=useRef(null);
 latestDocument.current=doc;
 const [progressPolling] = useState(() => createProgressPolling(1000));
 function forgetDocument() {
  active.current = null;
  clearTimeout(timer.current);
  sessionStorage.removeItem('documentId');
  const url = new URL(location.href);
  if (url.searchParams.has('document')) {
   url.searchParams.delete('document');
   history.replaceState(history.state, '', url);
  }
  setDoc(null);
  setStatusUnavailable(false);
  setStage('welcome');
 }
 async function poll(id) {
  clearTimeout(timer.current);
  const check = ++pollAttempt.current;
  const isCurrent = () => alive.current && active.current === id && pollAttempt.current === check;
  try {
   let data = await request('/api/documents/'+id+'?progress=1',{signal:AbortSignal.timeout(15000)});
   if (!isCurrent()) return;
   if(data.partialResultsAvailable && data.status!=='complete'){
    if(partialSnapshot.current?.id!==id||partialSnapshot.current.previewRevision!==data.previewRevision){
     const base=partialSnapshot.current;
     const cursor=base?.id===id&&base.cursor?base.cursor:'start';
     const response=await request('/api/documents/'+id+'?since='+encodeURIComponent(cursor),{signal:AbortSignal.timeout(15000)});
     if(!isCurrent())return;
     try{data=expandPreview(base,response);}catch{partialSnapshot.current=null;throw Error('Refreshing document preview');}
     if(!isCurrent())return;
     partialSnapshot.current=data;
    }else data={...partialSnapshot.current,...data};
   }
   if (!isCurrent()) return;
   data=mergeDocumentSnapshot(latestDocument.current,data);
   if(data.recoveryPending)partialSnapshot.current=null;
   latestDocument.current=data;
   setDoc(data);
   setStatusUnavailable(false);
   setError(data.status === 'error' ? data.message : '');
   if (data.status === 'complete') {
    setStage('results');
    return;
   }
   const hasResults=data.fieldSequence
    ?data.pages?.some(page=>page.fields?.some(field=>field.fieldReady===true))
    :Boolean(data.pages?.length);
   setStage(current=>current==='results'||hasResults?'results':'processing');
   if (data.status === 'error') return;
   const {changed,delay} = progressPolling.observe(documentProgress(data));
   if (changed) setLastChange(Date.now());
   timer.current = setTimeout(() => poll(id), delay);
  } catch (error) {
   if (!isCurrent()) return;
   if (error.status === 404 && !latestDocument.current?.pages?.some(p=>p.fields?.length)) forgetDocument();
   else {
    progressPolling.reset();
    setStatusUnavailable(true);
    setStage(current=>current==='results'?current:'processing');
    timer.current = setTimeout(() => poll(id), 5000);
   }
   setError(error.name==='TimeoutError'?'Progress request timed out. Retrying automatically.':error.message);
  }
 }
 useEffect(()=>{alive.current=true;const previous=new URLSearchParams(location.search).get('document');if(previous){active.current=previous;sessionStorage.setItem('documentId',previous);setDoc({id:previous,message:'Loading document…'});setStage('processing');void poll(previous);}else sessionStorage.removeItem('documentId');return()=>{alive.current=false;clearTimeout(timer.current);};},[]);
 const uploadInProgress=stage==='processing'&&!doc?.id;
 useEffect(()=>{
  if(!uploadInProgress)return;
  const warn=event=>{if(uploading.current&&!active.current){event.preventDefault();event.returnValue='';}};
  window.addEventListener('beforeunload',warn);
  return()=>window.removeEventListener('beforeunload',warn);
 },[uploadInProgress]);
 function choose(file){if(!file||uploading.current)return;if(!/\.pdf$/i.test(file.name)||file.size>30*1024*1024||!file.size){setError('Choose a non-empty PDF under 30 MB.');return;}setError('');setPending(file);setStage('confirmation');}
 function chooseFiles(files) {
  if (files.length<2) {choose(files[0]);return;}
  setError('');
  setBatchFiles(files);
  setStage('batch');
 }
 function openDocument(id) {
  progressPolling.reset();
  setStatusUnavailable(false);
  partialSnapshot.current=null;
  setDuplicate(null);
  setPending(null);
  active.current = id;
  sessionStorage.setItem('documentId',id);
  const url = new URL(location.href);
  url.searchParams.set('document',id);
  history.replaceState(history.state,'',url);
  setDoc(doc=>({...doc,id,message:'Loading document…'}));
  setStage('processing');
  return poll(id);
 }
 async function process(file, newCopy = false) {
  if (uploading.current) return;
  uploading.current = true;
  setDuplicate(null);
  setPending(null);
  setError('');
  setStarted(Date.now());
  setLastChange(Date.now());
  setDoc({name:file.name,message:'Uploading to the local reader…'});
  setStage('processing');
  try {
   const headers = {'Content-Type':'application/pdf','X-File-Name':encodeURIComponent(file.name)};
   if (newCopy) headers['X-Process-New-Copy'] = '1';
   const response = await apiFetch('/api/documents',{method:'POST',headers,body:file});
   const data = await response.json().catch(()=>null);
   if (response.status === 409 && data?.duplicate) {
    setDuplicate({file, saved:data.duplicate});
    setStage('welcome');
    return;
   }
   if (!response.ok || !data?.id) throw Error(data?.error || 'Could not upload the PDF. Please retry.');
   await openDocument(data.id);
  } catch (error) {
   setError(error.message);
   setStage('welcome');
  } finally {
   uploading.current = false;
  }
 }
 async function closeDocument(dirty) {
  const close = await confirm({
   title: 'Close this document?',
   message: 'You can reopen the saved document from My documents.'+(dirty?' Unsaved edits will be lost.':''),
   confirmLabel: 'Close document',
  });
  if (!close) return;
  forgetDocument();
  setError('');
 }
 async function clear(){const failed=doc?.status==='error';if(!await confirm({title:failed?'Remove failed upload?':'Cancel processing?',message:failed?'This upload will be removed from My documents.':'Processing will stop and this upload will be removed. You can upload another PDF afterward.',confirmLabel:failed?'Remove upload':'Cancel processing',danger:true}))return false;try{if(active.current){const r=await apiFetch('/api/documents/'+active.current,{method:'DELETE'});if(!r.ok&&r.status!==404)throw Error((await r.json()).error||'Could not cancel. Please retry.');}forgetDocument();setError('');return true;}catch(e){setError(e.message);return false;}}
 if (batch || stage==='batch') return <main className="portal-main">
  <Batch files={batchFiles} savedId={batch} onBack={()=>{setBatch(null);setBatchFiles([]);setStage('welcome');}}/>
 </main>;
 return <><main>{stage==='welcome'&&<Welcome onFiles={chooseFiles}/>} {stage==='confirmation'&&pending&&<Confirmation file={pending} onFile={choose} onProcess={process} onCancel={()=>{setPending(null);setStage('welcome');}}/>}{stage==='processing'&&<Processing job={doc||{}} started={started} lastChange={lastChange} statusUnavailable={statusUnavailable} onCancel={()=>clear()} onRetry={()=>{setError('');if(active.current)void poll(active.current);}} onReplace={async file=>{if(!file)return;if(!/\.pdf$/i.test(file.name)||file.size>30*1024*1024||!file.size){setError('Choose a non-empty PDF under 30 MB.');return;}if(await clear())choose(file);}}/>}<div id="error" role="alert" hidden={!error}>{error}</div>{stage==='results'&&doc&&<Results key={doc.id} doc={doc} setDoc={setDoc} error={setError} onClose={closeDocument} statusUnavailable={statusUnavailable} onRetry={()=>{if(active.current)void poll(active.current);}}/>}</main><footer>PDF Extractor HDM <span>Read the details. Keep the context.</span></footer>
 {duplicate&&<Modal className="portal-confirm duplicate-dialog" labelledBy="duplicate-title" describedBy="duplicate-description" onClose={()=>setDuplicate(null)}>
  <h2 id="duplicate-title">This PDF is already in My documents</h2>
  <p className="duplicate-filename">{duplicate.saved.name}</p>
  <p id="duplicate-description">Open the saved copy to keep your results and edits, or run OCR again on a separate copy.</p>
  <div className="duplicate-actions">
   <button type="button" className="primary" autoFocus onClick={()=>openDocument(duplicate.saved.id)}>Open saved copy</button>
   <button type="button" onClick={()=>process(duplicate.file,true)}>Process a new copy</button>
   <button type="button" className="duplicate-cancel" onClick={()=>setDuplicate(null)}>Cancel</button>
  </div>
 </Modal>}</>;
}
function displayLabel(label){
 if(label==='Claim reference number')return 'Claim reference number (ICN)';
 if(label==='Document control number')return 'Document control number (DCN)';
 return label;
}
function detailGroup(label){
 if(/^Patient /.test(label))return 'Patient';
 if(/^Insured /.test(label))return 'Insured';
 if(/provider|facility|billing|taxonomy/i.test(label))return 'Providers';
 if(/ICD/.test(label))return 'Clinical';
 if(/^Box 30/.test(label))return 'Financial';
 if(/payer|payee|recipient/i.test(label))return 'Payer and payee';
 if(/balance|payment gap/i.test(label))return 'Claim payment totals';
 return 'Document information';
}
function readerEntries(page,background){
 const fields=(page.fields||[]).map((field,fi)=>({field,fi}));
 if(background)return fields;
 for(const [index,d] of (page.details||[]).entries()){
  // Keep saved OCR indices stable. Inline derived values never become OCR votes.
  const sources=(page.fields||[]).filter(f=>d.source?.endsWith(' · '+f.label));
  const parent=sources.length===1?sources[0]:null;
  const targets=d.targets?.length?d.targets:[{page:page.number,label:d.label,bbox:d.bbox||parent?.bbox}];
  const field={...d,group:d.group||parent?.group||detailGroup(d.label),targets};
  fields.push({field,fi:'detail-'+index,derived:true});
 }
 return fields;
}
function DerivedField({field,selected,onSelect,pending}){
 const {label,value,source,targets}=field;
 const first=targets[0];
 const status=/verify/i.test(source)?'Check source':/verified field/i.test(source)?'From verified field':'Derived';
 return <div className={'edit-field derived-field'+(selected?' selected-field':'')}>
  <label>{label}</label>
  <div className="field-control">
   <button type="button" className="field-display" aria-label={label+' '+value+'. Show in original'} onClick={()=>onSelect(first)}>{value}</button>
  </div>
  <small>{status}</small>
  <div className="derived-source">{source}{pending?' · Based on saved values':''}</div>
  {selected&&!first.bbox&&<div className="derived-source">Exact location unavailable for this saved page.</div>}
  {targets.length>1&&<div className="source-links">{targets.map((target,index)=>
   <button key={index} type="button" onClick={()=>onSelect(target)}>Page {target.page} · {target.label}</button>)}</div>}
 </div>;
}
function Field({icnWarning,field,pi,fi,draft,editing,saving,selected,onSelect,onEdit,onChange,onConfirm,onAcceptReading,aiState,onAiOpen,onAiCancel,onAiUse}){
 const key=pi+':'+fi,value=draft?.value??formatFieldDate(field.value??'',field.label),input=useRef(null),wasEditing=useRef(false);
 useEffect(()=>{if(editing&&!wasEditing.current)input.current?.focus();wasEditing.current=editing;},[editing]);
 const label=value||(field.verificationQueued?'Waiting for this field':field.verificationActive?'Reading this field…':field.verificationPending?'Waiting for verification':field.templateBlank?'Blank template':field.blankConfirmed?'Blank (optional)':'Please check this value');
 const status=field.verificationInterrupted?'Verification interrupted — check the original':field.verificationQueued?'Waiting for earlier fields':field.verificationActive?'The selected readers are checking this field':field.verificationPending?'Verification running in the background':draft?'Unsaved change':needsReview(field)?(field.ocrComparison?.agreed===false?'Needs review':'Needs attention'):field.reviewed?'Reviewed':field.templateBlank?'Blank template':field.blankConfirmed?'Blank (optional)':field.value?'Extracted':'Needs review';
 const canConfirm=needsReview(field)&&(Boolean(field.value)||field.blankConfirmed)&&!draft&&!editing;
 const confirmedWarning=field.manuallyConfirmed&&field.verification?.status==='attention';
 const props={ref:input,id:'entry-'+key,value,hidden:!editing,disabled:saving,placeholder:'Please check this value',onFocus:()=>onSelect(false),onChange:e=>onChange(e.target.value)};
 return <div className={'edit-field'+(icnWarning?' duplicate-icn':'')+(selected?' selected-field':'')+(needsReview(field)?' verification-issue':'')}><label htmlFor={'entry-'+key}>{displayLabel(field.label)}{icnWarning&&<strong className="icn-alert"> · {icnWarning}</strong>}</label><div className={'field-control'+(canConfirm?' with-confirm':'')}><button type="button" className="field-display" hidden={editing} onClick={()=>onSelect()} aria-label={`${field.label}: ${label}. Show in original`}>{label}</button>{field.kind==='checkbox'?<select {...props}><option value="">Choose an option</option><option>None selected</option>{(field.options||[]).map(o=><option key={o.label}>{o.label}</option>)}</select>:field.value?.includes('\n')||/address|facility/i.test(field.label)?<textarea {...props} rows={2} maxLength={4000}/>:<input {...props} type="text" maxLength={4000}/>}<button type="button" className="field-edit-button" disabled={saving||!onEdit} aria-label={`${editing?'Save and confirm':'Edit'} ${field.label}`} title={editing?'Save and confirm this value':'Edit field'} onClick={onEdit}><Icon name={editing?'check':'pencil'} size={16}/></button>{canConfirm&&<button type="button" className="field-edit-button field-confirm-button" disabled={saving} title="Confirm as correct" aria-label={`Confirm ${field.label} as correct`} onClick={onConfirm}><Icon name="check" size={16}/></button>}</div><small title={field.verification?.messages?.join(' ')}>{status}{confirmedWarning&&<span className="field-confirm-warning"> · Automatic warning</span>}</small><AiFieldCheck state={aiState} field={field} disabled={saving||!!draft||editing} onOpen={onAiOpen} onCancel={onAiCancel} onUse={onAiUse}/>{<details className="field-comparison"><summary>Compare readings</summary>{!field.ocrComparison?.readings?.length&&<p className="muted">Separate reader readings are not available for this field.</p>}<ul className="ocr-readings">{(field.ocrComparison?.readings||[]).map((reading,index)=><li key={reading.reader}><strong>{reading.reader}</strong><div className="ocr-reading-value"><button type="button" className="field-edit-button field-confirm-button" aria-label={`Accept ${reading.reader} reading for ${field.label}`} title={saving?'Available when saving finishes':'Accept this reading as correct'} disabled={saving||!!draft||editing||reading.state!=='read'||!reading.text?.trim()} onClick={()=>onAcceptReading(index)}><Icon name="check" size={16}/></button><span>{reading.state==='read'?(reading.text||'Blank'):reading.state==='unreadable'?'Unreadable':'Unavailable'}</span></div></li>)}</ul></details>}</div>;
}
function ReviewIconButton({label,icon,iconUrl,className='',...props}){
 return <button type="button" className={'review-icon '+className} title={label} aria-label={label} {...props}>
  {iconUrl?<img src={iconUrl} width="18" height="18" alt=""/>:<Icon name={icon} size={18}/>}
 </button>;
}

function ReviewDivider({value,onChange,onFinish}){
 const drag=useRef(null);
 const resize=value=>onChange(Math.round(Math.min(65,Math.max(35,value))));
 return <div className="review-divider" role="separator" tabIndex={0} aria-orientation="vertical"
  aria-label="Resize extracted fields and PDF panes" aria-valuemin={35} aria-valuemax={65} aria-valuenow={value}
  aria-valuetext={value+'% extracted fields'} title="Drag to resize panes"
  onPointerDown={event=>{
   if(event.button!==0||drag.current)return;
   const handle=event.currentTarget;
   drag.current={id:event.pointerId,x:event.clientX,value,width:handle.parentElement.clientWidth};
   handle.setPointerCapture(event.pointerId);
  }}
  onPointerMove={event=>{
   const start=drag.current;
   if(start?.id===event.pointerId)resize(start.value+(event.clientX-start.x)*100/start.width);
  }}
  onLostPointerCapture={()=>{drag.current=null;onFinish();}}
  onKeyDown={event=>{
   const step=event.shiftKey?10:2;
   const target={ArrowLeft:value-step,ArrowRight:value+step,Home:35,End:65}[event.key];
   if(target===undefined)return;
   event.preventDefault();
   resize(target);
   onFinish();
  }}><span/></div>;
}

function Results({doc,setDoc,error,onClose,statusUnavailable=false,onRetry}){
 doc={...doc,pages:Array.isArray(doc.pages)?doc.pages:[]};
 const ai=useManualAi(doc.id);
 const background=doc.status!=='complete';
 const {confirm,setLeaveWarning,navActionsTarget}=useSession(),[selected,setSelected]=useState(-1),[mode,setMode]=useState('organized'),[query,setQuery]=useState(''),[reviewOnly,setReviewOnly]=useState(false),[drafts,setDrafts]=useState({}),[editing,setEditing]=useState(null),[editAll,setEditAll]=useState(false),[saving,setSaving]=useState(false),[exporting,setExporting]=useState(false),[raw,setRaw]=useState(false),[sourceIndex,setSourceIndex]=useState(0),[sourceOpen,setSourceOpen]=useState(true),[sourceSelection,setSourceSelection]=useState(null),[selectedField,setSelectedField]=useState(null),[mobileSource,setMobileSource]=useState(false);
 const menu=useRef(null),operation=useRef(false),count=Object.keys(drafts).length;
 const fieldsPane=useRef(null),mobileScroll=useRef(null),workspaceRef=useRef(null);
 useLayoutEffect(()=>{
  const workspace=workspaceRef.current;
  if(!workspace)return;
  const size=()=>workspace.style.setProperty('--review-top',Math.round(workspace.getBoundingClientRect().top+window.scrollY)+'px');
  const observer=new ResizeObserver(size);
  observer.observe(workspace.closest('#results'));
  if(navActionsTarget)observer.observe(navActionsTarget.closest('header'));
  window.addEventListener('resize',size);size();
  return()=>{observer.disconnect();window.removeEventListener('resize',size);};
 },[navActionsTarget]);
 const [batchDocuments,setBatchDocuments]=useState([]);
 const [fieldsShare,setFieldsShare]=useState(52),[resizeRevision,setResizeRevision]=useState(0);
 useLayoutEffect(()=>{
  if(mobileSource||mobileScroll.current===null||!fieldsPane.current)return;
  const {top,focus}=mobileScroll.current;
  fieldsPane.current.scrollTop=top;
  if(focus)fieldsPane.current.querySelector('.selected-field .field-display:not([hidden])')?.focus({preventScroll:true});
  mobileScroll.current=null;
 },[mobileSource]);
 function openMobileSource(){
  if(!mobileSource&&window.matchMedia('(max-width: 760px)').matches){
   mobileScroll.current={top:fieldsPane.current?.scrollTop||0,focus:false};
  }
  setMobileSource(true);
 }
 useEffect(()=>{
  if(!doc.batch_id)return;
  const controller=new AbortController();
  let timer;
  async function loadBatch(){
   try{
    const result=await request('/api/documents?batch='+encodeURIComponent(doc.batch_id),{signal:controller.signal});
    if(controller.signal.aborted)return;
    setBatchDocuments(result.rows);
    if(result.rows.some(row=>['queued','processing'].includes(row.status)))timer=setTimeout(loadBatch,3000);
   }catch{
    if(!controller.signal.aborted)timer=setTimeout(loadBatch,5000);
   }
  }
  void loadBatch();
  return()=>{controller.abort();clearTimeout(timer);};
 },[doc.batch_id]);
 useEffect(() => {
  if (!count && !saving) return;
  const warnOnUnload = event => {
   event.preventDefault();
   event.returnValue = '';
  };
  window.addEventListener('beforeunload', warnOnUnload);
  return () => window.removeEventListener('beforeunload', warnOnUnload);
 }, [count, saving]);
 useEffect(()=>{setLeaveWarning(()=>saving?'Changes are still being saved. Wait for saving to finish before leaving.':count?'Your unsaved document edits will be lost. Save them first if you want to keep them.':'');return()=>setLeaveWarning(()=>'');},[count,saving]);
 useEffect(()=>{
  const close=e=>{
   document.querySelectorAll('#results .review-popover[open], .nav-document-actions .review-popover[open]').forEach(details=>{
    if(!details.contains(e.target))details.open=false;
   });
  };
  document.addEventListener('click',close);
  return()=>document.removeEventListener('click',close);
 },[]);
 function escapePopover(event){
  if(event.key!=='Escape'||!event.currentTarget.open)return;
  event.preventDefault();
  event.currentTarget.open=false;
  event.currentTarget.querySelector('summary').focus();
 }
 function choosePage(index){setSelected(index);setReviewOnly(false);if(index>=0)setSourceIndex(index);setSourceSelection(null);setSourceOpen(true);}
 function revealSource(pi,label,box,showMobile=true){
  setSourceIndex(pi);
  const page=doc.pages[pi];
  const validBox=page?.width>0&&page.height>0&&box&&[box.x0,box.y0,box.x1,box.y1].every(Number.isFinite)&&box.x1>box.x0&&box.y1>box.y0;
  setSourceSelection({page:pi,label,box:validBox?box:null});
  setSourceOpen(true);
  if(showMobile&&window.matchMedia('(max-width: 760px)').matches)openMobileSource();
 }
 function selectField(pi,fi,field,showMobile=true){
  setSelectedField(pi+':'+fi);
  revealSource(pi,field.label,field.bbox,showMobile);
 }
 function change(pi,fi,value){const key=pi+':'+fi;setDrafts(old=>{const next={...old};if(value===formatFieldDate(doc.pages[pi].fields[fi].value??'',doc.pages[pi].fields[fi].label))delete next[key];else next[key]={page:pi,field:fi,value};return next;});}
 async function save(){
  if(operation.current||!count||doc.recoveryPending)return;
  operation.current=true;
  setSaving(true);
  const changes=Object.values(drafts);
  const payload=changes.length===1?changes[0]:{changes};
  try {
   const result=await request('/api/documents/'+doc.id,jsonOptions('PATCH',{...payload,version:doc.version||0}));
   requireCorrectionFields(result,doc,changes);
   setDoc(current=>(current.version||0)>result.version?current:{...current,version:result.version,pages:current.status==='complete'?result.pages:current.pages.map((page,pi)=>({...page,fields:page.fields.map((field,fi)=>changes.some(change=>change.page===pi&&change.field===fi)?result.pages[pi].fields[fi]:field),serviceLines:result.pages[pi]?.serviceLines||page.serviceLines})),verification:result.verification});
   setDrafts({});
   setEditAll(false);
   setEditing(null);
   error('');
  }catch(failure){
   error(failure.message+' Unsaved changes have been kept.');
  }finally{
   setSaving(false);
   operation.current=false;
  }
 }
 async function finishFieldEdit(pi,fi){
  if(operation.current||doc.recoveryPending)return;
  const key=pi+':'+fi,field=doc.pages[pi].fields[fi];
  const value=drafts[key]?.value??formatFieldDate(field.value??'',field.label);
  operation.current=true;setSaving(true);
  try{
   const result=await request('/api/documents/'+doc.id,jsonOptions('PATCH',{page:pi,field:fi,value,confirmEdited:true,version:doc.version||0}));
   requireCorrectionFields(result,doc,[{page:pi,field:fi}]);
   setDoc(current=>(current.version||0)>result.version?current:{...current,version:result.version,pages:current.status==='complete'?result.pages:current.pages.map((page,index)=>index===pi?{...page,fields:page.fields.map((f,index)=>index===fi?result.pages[pi].fields[fi]:f),serviceLines:result.pages[pi].serviceLines}:page),verification:result.verification});
   setDrafts(old=>{const next={...old};delete next[key];return next;});
   setEditing(null);error('');
  }catch(failure){error(failure.message+' Your edit has been kept.');}
  finally{operation.current=false;setSaving(false);}
 }
 async function confirmField(pi, fi, field, readingIndex) {
  if (doc.recoveryPending || (background&&!field.fieldReady) || operation.current || drafts[pi+':'+fi]) return;
  const reading=readingIndex===undefined?null:field.ocrComparison?.readings[readingIndex];
  const acceptedValue=reading?(reading.normalizedValue||reading.text).trim():field.value;
  operation.current = true;
  selectField(pi, fi, field, false);
  try {
   const decision=field.userEdited&&readingIndex===undefined?true:await confirm({
    title: 'Confirm this field?',
    message: field.label + ': ' + (acceptedValue || 'Blank') + (reading?' ('+reading.reader+')':'') + '. Confirm that it matches the original PDF.',
    confirmLabel: 'Confirm as correct',
    editLabel: 'Edit '+field.label,
   });
   if(decision==='edit'){
    change(pi,fi,formatFieldDate(acceptedValue||'',field.label));
    setEditing(pi+':'+fi);
    return;
   }
   if(!decision)return;
   setSaving(true);
   const result = await request('/api/documents/'+doc.id,jsonOptions('PATCH',{
    page:pi, field:fi, ...(reading?{acceptReading:readingIndex}:{confirm:true}), version:doc.version,
   }));
   requireCorrectionFields(result,doc,[{page:pi,field:fi}]);
   setDoc(current=>(current.version||0)>result.version?current:{...current,version:result.version,pages:current.status==='complete'?result.pages:current.pages.map((page,index)=>index===pi?{...page,fields:page.fields.map((field,index)=>index===fi?result.pages[pi].fields[fi]:field),serviceLines:result.pages[pi].serviceLines}:page),verification:result.verification});
   error('');
  } catch (failure) {
   error(failure.message);
  } finally {
   setSaving(false);
   operation.current = false;
  }
 }
 async function discard(){if(saving||!await confirm({title:'Discard changes?',message:'Your unsaved edits will be lost. Saved document information will remain unchanged.',confirmLabel:'Discard changes',danger:true}))return;setDrafts({});setEditing(null);setEditAll(false);}
 async function download(format){if(background||operation.current||count)return;operation.current=true;setExporting(true);error('');if(menu.current)menu.current.open=false;try{let blob;if(format==='xlsx'){const response=await apiFetch(`/api/documents/${doc.id}/export.xlsx?raw=${raw?'1':'0'}`);if(!response.ok)throw Error((await response.json()).error);blob=await response.blob();}else{await request(`/api/documents/${doc.id}/exports/${format}`,{method:'POST'});const pages=raw?doc.pages:doc.pages.map(p=>({number:p.number,type:p.type,fields:(p.fields||[]).map(f=>({group:f.group,label:f.label,value:f.value,status:f.status})),serviceLines:p.serviceLines,details:p.details,explanations:p.explanations,warnings:p.warnings}));const text=format==='json'?JSON.stringify({filename:doc.name,pages},null,2):`${doc.name}\n\n`+doc.pages.map(p=>`PAGE ${p.number} — ${p.type}\n${(p.fields||[]).map(f=>`${f.label}: ${f.value||(f.reviewed||f.blankConfirmed?'':'Needs review')}`).join('\n')}\n${(p.details||[]).map(d=>d.label+' ('+d.source+'): '+d.value).join('\n')}${raw?'\nPAGE TEXT\n'+p.text:''}\n`).join('\n');blob=new Blob([text],{type:format==='json'?'application/json':'text/plain;charset=utf-8'});}const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=doc.name.replace(/\.pdf$/i,'')+'.'+format;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){error(e.message||'Export failed. Please try again.');}finally{setExporting(false);operation.current=false;}}
 const visibleField=f=>!background||!doc.fieldSequence||f.fieldReady===true;
 const fields=doc.pages.flatMap(p=>p.fields||[]).filter(visibleField),v=doc.verification,q=query.trim().toLowerCase();
 const icns=useIcnCheck(doc);
 const entriesByPage=doc.pages.map(page=>readerEntries(page,background));
 const fieldCount=background?fields.length:entriesByPage.reduce((sum,entries)=>sum+entries.length,0);
 const shown=doc.pages.map((page,pi)=>({page,pi,
  fields:entriesByPage[pi].filter(({field:f,derived})=>{
   if(derived)return !reviewOnly&&(!q||[f.label,f.group,f.value,f.source].join(' ').toLowerCase().includes(q));
   return visibleField(f)&&(!reviewOnly||needsReview(f))&&(!q||[f.group,displayLabel(f.label),f.value,formatFieldDate(f.value,f.label)].join(' ').toLowerCase().includes(q));
  }),
  explanation:page.explanations&&!reviewOnly&&(!q||page.explanations.toLowerCase().includes(q))
 })).filter(p=>(selected<0||p.pi===selected)&&((!q&&!reviewOnly)||p.fields.length||p.explanation));
 const disabled=background||!!count||saving||exporting;
 return <section id="results">
  {ai.target&&!doc.recoveryPending&&<AiDialog key={ai.target.pi+':'+ai.target.fi} ai={ai}/>}
  <div className="result-heading review-heading">
   <div className="review-document-info">
    <h1 id="filename">{doc.name}</h1>
    <IcnSummary check={icns} onSelect={({pi,fi,field})=>{
     setQuery('');setMode('organized');setMobileSource(false);choosePage(pi);selectField(pi,fi,field);
     requestAnimationFrame(()=>document.getElementById('entry-'+pi+':'+fi)?.closest('.edit-field')?.scrollIntoView({block:'center'}));
    }}/>
    <div className="review-context">
     {doc.batch_id&&<nav className="review-batch-navigation" aria-label="Batch documents">
      <a className="action-button" href={batchHref(doc.batch_id)}><Icon name="files" size={16}/>View batch</a>
      <details className="export-menu review-popover review-switch" onKeyDown={escapePopover}>
       <summary aria-label="Switch document"><img src={switchIcon} width="16" height="16" alt=""/>Switch document</summary>
       <ul>{batchDocuments.map(row=>{
        const current=row.id===doc.id;
        return <li key={row.id}>
         {current?<span className="review-document-option" aria-current="page"><Icon name="file-text" size={16}/><span>{row.name}</span><small>Current</small></span>
          :row.status==='complete'?<a className="review-document-option" href={'/portal?document='+row.id}><Icon name="file-text" size={16}/><span>{row.name}</span></a>
          :<span className="review-document-option"><Icon name="file-text" size={16}/><span>{row.name}</span><small>{row.status==='error'?'Failed':row.status==='processing'?'Processing':'Queued'}</small></span>}
        </li>;
       })}</ul>
      </details>
     </nav>}
     <span id="edit-status" role="status">{saving?'Saving changes…':count?count+' unsaved changes':statusUnavailable?'Progress unavailable · showing last received results':background?(doc.fieldSequence?'Displayed fields are ready to review and edit':'Early results · read-only while verification finishes'):'All changes saved'}</span>
    </div>
   </div>
   {navActionsTarget&&createPortal(<div className="review-actions" aria-label="Document actions">
    <div className="review-action-group" aria-label="Editing actions" role="group">
     <ReviewIconButton id="edit-all" label={editAll?'Finish editing':'Edit all'} icon={editAll?'check':'pencil'} disabled={!fields.length||saving||(background&&!doc.fieldSequence)} onClick={()=>{setEditAll(!editAll);setEditing(null);}}/>
     <ReviewIconButton id="discard-edits" label="Discard changes" iconUrl={undoIcon} disabled={!count||saving} onClick={discard}/>
     <ReviewIconButton id="save-edits" label="Save changes" icon="save" disabled={!count||saving||doc.recoveryPending} onClick={save}/>
    </div>
    <div className="review-action-group" aria-label="Export and document actions" role="group">
     <ReviewIconButton id="download-excel" className="primary" label={exporting?'Preparing export':'Export Excel'} icon="download" disabled={disabled} onClick={()=>download('xlsx')}/>
     <details ref={menu} className="export-menu review-popover" onKeyDown={escapePopover}>
      <summary className="review-icon" aria-label="More exports" title="More exports"><img src={ellipsisIcon} width="18" height="18" alt=""/></summary>
      <div><button id="download-text" disabled={disabled} onClick={()=>download('txt')}>Text file</button><button id="download-json" disabled={disabled} onClick={()=>download('json')}>JSON file</button><label><input type="checkbox" id="include-raw" checked={raw} onChange={e=>setRaw(e.target.checked)}/> Include raw OCR</label></div>
     </details>
     <ReviewIconButton id="reset" label="New document" icon="plus" disabled={saving||exporting} onClick={()=>onClose(!!count)}/>
    </div>
   </div>,navActionsTarget)}
  </div>
  {doc.recoveryPending?<div className="notice" role="status" id="results-recovering">The backend is recovering. Your last displayed fields and unsaved edits are kept. Saving and AI checks resume when the backend catches up.</div>:statusUnavailable?<div className="notice" role="status" id="results-progress-unavailable">Progress is temporarily unavailable. These are the last received results; we cannot confirm whether processing continues. Your displayed fields and unsaved edits are kept. Retrying automatically. <button type="button" className="text-button" onClick={onRetry}>Retry status</button></div>:background&&<p className="notice" role="status">{doc.status==='error'?'Verification stopped. These results are incomplete; check the original PDF.':doc.fieldSequence?`${fields.length} fields ready. You can edit or accept the displayed fields now. Checking the remaining fields in the background… Export unlocks when the document is complete.`:`You can read the extracted data now. Verification is running in the background for ${fields.filter(f=>f.verificationPending).length} fields. Values may change as checks finish. Editing and exports unlock when processing completes.`}</p>}
  <div className="summary-strip" aria-label="Document summary">
   {[['Pages','pages',doc.pages.length],[background?(doc.fieldSequence?'Completed fields':'Fields found'):'Extracted fields','fields',fieldCount]].map(([label,id,value])=><div key={id}><span>{label}</span><strong id={'stat-'+id}>{value}</strong></div>)}
   <div><span>Service lines</span><strong id="stat-services">{doc.pages.reduce((n,p)=>n+(p.serviceLines?.length||0),0)}</strong></div>
   {v?.issues?.length?<details className="review-issues review-popover" onKeyDown={escapePopover}>
    <summary title="Show issues"><span>Needs review</span><strong id="stat-review">{fields.filter(needsReview).length}</strong><Icon name="chevron-down" size={14}/></summary>
    <ul>{v.issues.map((issue,i)=>{
     const pi=doc.pages.findIndex(p=>p.number===issue.page);
     const field=doc.pages[pi]?.fields[issue.field];
     return <li key={i}><button type="button" onClick={event=>{
      event.currentTarget.closest('details').open=false;
      if(pi<0)return;
      choosePage(pi);
      setMode('organized');
      if(field)selectField(pi,issue.field,field);
     }}>Page {issue.page}: {field?.label||'Page check'} — {issue.message}</button></li>;
    })}</ul>
   </details>:<div><span>Needs review</span><strong id="stat-review">{fields.filter(needsReview).length}</strong></div>}
  </div>

 <div className="review-mobile-switch" aria-label="Review pane">
  <button type="button" aria-pressed={!mobileSource} onClick={()=>setMobileSource(false)}>Extracted fields</button>
  <button type="button" aria-pressed={mobileSource} onClick={()=>{setSourceOpen(true);openMobileSource();}}>Original PDF</button>
 </div>
 <div ref={workspaceRef} className={'workspace'+(sourceOpen&&doc.pages.length?' with-source':'')+(mobileSource?' mobile-source-active':'')} style={{'--fields-share':fieldsShare+'%'}}><div className="review-fields-pane"><div className="review-fields-controls"><div className="review-controls-top"><h2>Extracted fields</h2><label className="visually-hidden" htmlFor="search">Search this document</label><input id="search" type="search" placeholder="Search fields…" value={query} onChange={e=>{setQuery(e.target.value);setSelected(-1);}}/></div><div className="review-controls-bottom"><label className="visually-hidden" htmlFor="field-page-select">Document page</label><select id="field-page-select" value={selected} onChange={e=>choosePage(Number(e.target.value))}><option value={-1}>All pages</option>{doc.pages.map((page,i)=><option key={page.number} value={i}>Page {page.number} · {page.type}</option>)}</select><label className="review-filter"><input id="review-only" type="checkbox" checked={reviewOnly} onChange={e=>{setReviewOnly(e.target.checked);setSelected(-1);}}/> Needs review only</label><span id="search-count" aria-live="polite">{shown.reduce((n,p)=>n+p.fields.length,0)} fields</span></div></div>
 <article ref={fieldsPane} tabIndex={0} aria-label="Extracted field list"><div className="page-heading" hidden={selected<0&&sourceOpen}>{selected>=0&&<div><h2 id="page-type">{doc.pages[selected]?.type}</h2></div>}<button id="source-toggle" hidden={sourceOpen} onClick={()=>{setSourceOpen(true);openMobileSource();}}>Show original ↗</button></div><div className="tabs" role="tablist" aria-label="Reading mode" hidden={selected<0}><button role="tab" aria-selected={mode==='organized'} id="organized-tab" onClick={()=>setMode('organized')}>Organized view</button><button role="tab" aria-selected={mode==='text'} id="text-tab" onClick={()=>setMode('text')}>Page text</button></div>
 <div id="page-content">{selected>=0&&mode==='text'?<><p className="notice">Raw OCR is retained for reference. Use the organized view for reviewed values.</p><pre><Highlight query={query} text={doc.pages[selected]?.text||'No readable text detected. Please check the original page.'}/></pre></>:shown.length?shown.map(({page,pi,fields:entries,explanation})=><section className="overview-page" key={pi}><div className="overview-heading"><h3>Page {page.number} · {page.type}</h3></div>{(page.warnings||[]).map((w,i)=><p className="notice" key={i}>{w}</p>)}{entries.length?[...new Set(entries.map(({field})=>field.group))].map(group=><fieldset className="edit-group" key={group}><legend>{group}</legend><div className="edit-grid">{entries.filter(({field})=>field.group===group).map(({field,fi,derived})=>{
  const key=pi+':'+fi;
  if(derived)return <DerivedField key={key} field={field} selected={selectedField===key} pending={!!count} onSelect={target=>{
   const targetPage=doc.pages.findIndex(p=>p.number===target.page);
   if(targetPage<0)return;
   setSelectedField(key);
   revealSource(targetPage,target.label, target.bbox);
  }}/>;
  return <Field key={key} icnWarning={icns.alerts.get(key)} field={field} pi={pi} fi={fi} draft={drafts[key]} editing={editAll||editing===key} saving={saving||doc.recoveryPending||(background&&!field.fieldReady)} selected={selectedField===key} onSelect={showMobile=>selectField(pi,fi,field,showMobile)} onEdit={editAll?null:()=>editing===key?finishFieldEdit(pi,fi):setEditing(key)} onChange={value=>change(pi,fi,value)} onConfirm={()=>confirmField(pi,fi,field)} onAcceptReading={index=>confirmField(pi,fi,field,index)} aiState={ai.checks[key]} onAiOpen={()=>ai.setTarget({pi,fi,label:field.label})} onAiCancel={()=>ai.cancel(key)} onAiUse={value=>{change(pi,fi,value);setEditing(key);}}/>;})}</div></fieldset>):explanation?null:<p className="muted">{background&&doc.fieldSequence?'Checking fields in the background. Completed fields will appear here.':'No structured fields on this page. Open the page to read its full text.'}</p>}{explanation&&<details className="content-section"><summary>Payment explanations</summary><pre><Highlight query={query} text={page.explanations}/></pre></details>}</section>):<p className="empty">No fields match your filters.</p>}</div>
 {selected>=0&&mode==='text'&&<details id="review"><summary id="review-label">Advanced: low-confidence words in full-page OCR</summary><p>These words had low OCR confidence. Select one to locate it in the original.</p><div id="review-words">{(doc.pages[selected]?.uncertain||[]).map((word,i)=><button key={i} title={`OCR confidence: ${word.confidence}%`} onClick={()=>revealSource(selected,word.text,word.bbox)}>{word.text}</button>)}</div></details>}</article></div>
 {sourceOpen&&doc.pages.length>0&&<ReviewDivider value={fieldsShare} onChange={setFieldsShare} onFinish={()=>setResizeRevision(value=>value+1)}/>}
 <PdfViewer doc={doc} sourceIndex={sourceIndex} selection={sourceSelection} open={sourceOpen} mobileSource={mobileSource} onPage={choosePage} resizeRevision={resizeRevision}
  onBackToFields={()=>{if(mobileScroll.current)mobileScroll.current.focus=true;setMobileSource(false);}}
  onClose={()=>{setSourceOpen(false);setMobileSource(false);}}/></div></section>;
}
