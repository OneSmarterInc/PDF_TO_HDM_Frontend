export function createProgressPolling(initialDelay) {
 let previous;
 let delay = initialDelay;

 return {
  observe(progress) {
   const changed = progress !== previous;
   previous = progress;
   delay = changed ? initialDelay : Math.min(delay + 1000, 3000);
   return {changed, delay};
  },
  reset() {
   previous = undefined;
   delay = initialDelay;
  },
 };
}

export function documentProgress(job) {
 return JSON.stringify([job.status, job.message, job.completed, job.total,
  job.pageProgress, job.verified, job.verifyTotal, job.pageEngines, job.previewRevision, job.processingPhase]);
}

export function fieldProgressDisplay(job){
 if(job.processingPhase==='locating')return {title:'LOCATING FIELDS',label:'Locating field boxes. No field checks completed yet.',value:undefined};
 if(job.processingPhase==='verifying'){
  const fields=(job.pages||[]).flatMap(page=>page.fields||[]);
  const ready=job.fieldsReady??fields.filter(field=>field.fieldReady===true).length;
  const checked=job.fieldsChecked??job.verified??0;
  const pending=Math.max(0,checked-ready);
  return {title:'CHECKING FIELDS',label:`${ready} fields ready to view.${pending?` ${pending} initial checks finished; further verification pending.`:''} ${job.message||''}`,value:undefined};
 }
 if(job.processingPhase==='coverage')return {title:'CHECKING PAGE COVERAGE',label:job.message,value:undefined};
 if(job.processingPhase==='finalizing')return {title:'FINAL CHECKS',label:job.message,value:undefined};
 return null;
}

export function canOpenFields(row) {
 return row.status === 'complete' || (row.status === 'processing' && row.hasReadyFields === true);
}

export function batchProgress(rows) {
 return JSON.stringify(rows.map(row => [row.id, row.status, row.hasReadyFields, row.message]));
}
