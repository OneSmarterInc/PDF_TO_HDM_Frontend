import React from 'react';

export function reviewExplanation(field){
 const readings=field.ocrComparison?.readings||[];
 if(readings.some(r=>r.state!=='read'))return 'A reader could not finish this field. Check the available readings against the PDF.';
 if(readings.some(r=>r.text?.trim()&&r.normalizedValue===''))return 'A reading does not match the expected format. Compare it with the original PDF.';
 if(field.reason==='The optional entry area could not be confirmed blank')return 'The entry area could not be confirmed blank. Check the original PDF.';
 if(field.ocrComparison?.agreed===false)return 'The readers returned different values. Compare the highlighted text with the PDF.';
 return field.reason||field.verification?.messages?.[0]||'Check this value against the original PDF.';
}
export function readingExplanation(reading,field){
 if(reading.state!=='read')return '';
 if(reading.normalizedValue===''&&reading.text?.trim())return 'Not accepted automatically: invalid format or printed label.';
 if(field.sourceFormat==='procedure-modifier'&&reading.normalizedValue)return `Value for this field: ${reading.normalizedValue} (split from the shared procedure/modifier cell).`;
 if(reading.normalizedValue&&reading.normalizedValue!==reading.text?.trim())return `Interpreted value: ${reading.normalizedValue}`;
 return '';
}
export function ReadingDifference({text='',other}){
 if(!text.trim())return 'Blank';
 if(typeof other!=='string')return text;
 const value=text.trim(),reference=other.trim();
 if(value===reference)return value;
 let start=0,end=0;
 while(start<Math.min(value.length,reference.length)&&value[start]===reference[start])start++;
 while(end<Math.min(value.length,reference.length)-start&&value[value.length-end-1]===reference[reference.length-end-1])end++;
 const changed=value.slice(start,value.length-end);
 return <>{value.slice(0,start)}{changed?<mark className="reading-difference">{changed}</mark>:<span className="reading-difference" aria-label="Missing characters">[missing]</span>}{end?value.slice(-end):''}</>;
}
