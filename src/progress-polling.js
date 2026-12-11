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
 if(job.processingPhase==='verifying')return {title:'CHECKING FIELDS',label:`${job.fieldsChecked??job.verified??0} of ${job.fieldsFound??job.verifyTotal??0} field checks complete. A completed check may still need review. ${job.message||''}`,value:undefined};
 if(job.processingPhase==='coverage')return {title:'CHECKING PAGE COVERAGE',label:job.message,value:undefined};
 if(job.processingPhase==='finalizing')return {title:'FINAL CHECKS',label:job.message,value:undefined};
 return null;
}

export function batchProgress(rows) {
 return JSON.stringify(rows.map(row => [row.id, row.status, row.message]));
}
