export const COURT='27_1';
export const BUCKET='https://indian-high-court-judgments.s3.ap-south-1.amazonaws.com/';
export const ACT='https://www.indiacode.nic.in/indiacode/handle/123456789/1798';
const ACT_PDF='https://indiacode.gov.in/server/api/core/bitstreams/e36db003-a500-4cf2-aaa3-05b529659cd2/content';
const judgmentCopies=new Map([
 ['data/pdf/year=2024/court=27_1/bench=hcaurdb/orders_2025_200800044512025_1.pdf','/sources/magma-hdi-v-shinde-2025.pdf'],
 ['data/pdf/year=2024/court=27_1/bench=newas/orders_2005_200200009622025_2.pdf','/sources/oriental-insurance-v-vaidya-2024.pdf']
]);
export function sparse(s){
 const counts=new Map(); for(const t of s.toLowerCase().match(/[a-z0-9]+/g)||[]){
 if(t.length<2)continue; let h=2166136261;for(const c of t)h=Math.imul(h^c.charCodeAt(0),16777619);h=h>>>0;
 counts.set(h,(counts.get(h)||0)+1);}
 const indices=[...counts.keys()].sort((a,b)=>a-b);return {indices,values:indices.map(k=>1+Math.log(counts.get(k)))};
}
export function fuse(lists,limit=12,perDocument=3){
 const m=new Map();for(const list of lists)list.forEach((p,i)=>{let v=m.get(p.id)||{...p,rank:0};v.rank+=1/(60+i+1);m.set(p.id,v)});
 const per=new Map();return [...m.values()].sort((a,b)=>b.rank-a.rank).filter(p=>{const k=p.payload.doc_id;const n=per.get(k)||0;per.set(k,n+1);return n<perDocument}).slice(0,limit);
}
export function source(p,i){
 const d=p.payload;
 const page=d.page||1;
 const actUrl=d.source_key===ACT_PDF?ACT_PDF+'#page='+page:ACT;
 const caseUrl=judgmentCopies.get(d.source_key)||(typeof d.source_key==='string'&&/^data\/pdf\/year=\d{4}\/court=27_1\/bench=[\w-]+\/[^/]+\.pdf$/i.test(d.source_key)?BUCKET+d.source_key.split('/').map(encodeURIComponent).join('/'):null);
 return {id:i+1,title:d.title||'Untitled document',date:d.date||'',court:d.court||'Bombay High Court',bench:d.bench||'',cnr:d.cnr||'',page,type:d.type,excerpt:d.text||'',url:d.type==='act'?actUrl:caseUrl?caseUrl+'#page='+page:null};
}
export function validCitations(answer,count){
 const groups=[...answer.matchAll(/\[\s*S\d[^\]\n]*\]/gi)].map(match=>match[0]);
 return groups.length>0&&groups.every(group=>/^\[\s*S[1-9]\d*(?:\s*,\s*S[1-9]\d*)*\s*\]$/.test(group)&&[...group.matchAll(/S(\d+)/g)].every(match=>Number(match[1])<=count));
}
export function filterFor(year,bench){
 const must=[{key:'scope',match:{value:'mva_bhc'}},{key:'type',match:{value:'case'}}];
 if(year)must.push({key:'decision_year',match:{value:year}});
 if(bench)must.push({key:'bench',match:{value:bench}});
 return {must};
}
