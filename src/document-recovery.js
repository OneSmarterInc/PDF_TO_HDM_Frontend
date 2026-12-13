const validPages=pages=>Array.isArray(pages)&&pages.every(p=>p&&typeof p==='object'&&Array.isArray(p.fields)&&p.fields.every(f=>f&&typeof f==='object'));
const hasFields=doc=>validPages(doc?.pages)&&doc.pages.some(p=>p.fields.length);
export function requireCorrectionFields(snapshot,previous,targets){
 if(!validPages(snapshot?.pages)||targets.some(({page,field})=>{
  const next=snapshot.pages[page]?.fields[field],old=previous.pages[page]?.fields[field];
  return !next||!old||next.label!==old.label||next.group!==old.group;
 }))throw Error('Updated field data is temporarily unavailable. Refresh status before saving again.');
}
export function mergeDocumentSnapshot(previous,incoming){
 const next={...incoming,pages:validPages(incoming.pages)?incoming.pages:[]};
 if(!previous||previous.id!==incoming.id||!hasFields(previous))return incoming.status==='complete'&&!next.pages.length
  ?{...next,status:'processing',recoveryPending:true,message:'Document results are temporarily unavailable. Retrying.'}:next;
 const behind=(incoming.version??0)<(previous.version??0)||!validPages(incoming.pages)||
  previous.pages.some((page,pi)=>{
   const candidate=incoming.pages[pi];
   return !candidate||candidate.number!==page.number||page.fields.some((field,fi)=>{
    const fresh=candidate.fields[fi];
    return !fresh||fresh.label!==field.label||fresh.group!==field.group||
     (field.fieldReady===true&&fresh.fieldReady!==true&&incoming.status!=='complete');
   });
  });
 if(behind)return {...previous,...incoming,version:previous.version,pages:previous.pages,
  verification:previous.verification,fieldSequence:previous.fieldSequence,
  recoveryPending:true,status:incoming.status==='complete'?'processing':incoming.status};
 return {...next,recoveryPending:false};
}

export function expandPreview(base,next){
 if(!next.baseCursor)return next;
 if(!base||base.id!==next.id||base.cursor!==next.baseCursor)throw Error('Refresh document preview');
 const {updates,...state}=next;
 const pages=updates.map(({meta,count,changed},i)=>{
  const fields=(base.pages[i]?.fields||[]).slice(0,count);
  for(const [index,field] of changed)fields[index]=field;
  if(fields.length!==count||Array.from(fields).some(f=>!f))throw Error('Incomplete preview');
  return {...(meta??base.pages[i]),fields};
 });
 return {...state,pages};
}
