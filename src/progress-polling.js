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
  job.pageProgress, job.verified, job.verifyTotal, job.pageEngines, job.previewRevision]);
}

export function batchProgress(rows) {
 return JSON.stringify(rows.map(row => [row.id, row.status, row.message]));
}
