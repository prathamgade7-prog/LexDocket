import test from 'node:test';import assert from 'node:assert/strict';import {sparse,fuse,source,validCitations,filterFor} from '../lib/core.mjs';
import {findAuthorities} from '../lib/authorities.mjs';
import {conditionalResearch} from '../lib/research-rules.mjs';
test('sparse hashes stable and sorted',()=>{let a=sparse('motor motor accident');assert.equal(a.indices.length,2);assert.deepEqual(a.indices,[...a.indices].sort((a,b)=>a-b));assert.ok(a.values.includes(1+Math.log(2)))});
test('reciprocal rank fusion and cap',()=>{const p=i=>({id:i,payload:{doc_id:'a'}});assert.equal(fuse([[p(1),p(2),p(3),p(4)],[p(2)]]).length,3);assert.equal(fuse([[p(1),p(2)],[p(2)]])[0].id,2)});
test('reject malformed or fabricated references including in citation groups',()=>{assert.equal(validCitations('text [S1]',1),true);assert.equal(validCitations('text [S2]',1),false);assert.equal(validCitations('text',1),false);assert.equal(validCitations('text [S1, S2]',2),true);assert.equal(validCitations('text [S1] later [S1, S7]',2),false)});
test('source links restricted to public Bombay corpus',()=>{const p={payload:{type:'case',source_key:'data/pdf/year=2024/court=27_1/bench=hcbombay/x.pdf',page:3}};assert.match(source(p,0).url,/#page=3$/);p.payload.source_key='https://bad.test/a.pdf';assert.equal(source(p,0).url,null)});
test('judgment search uses decision year and excludes archived legislation',()=>{const f=filterFor(2024,'hcaurdb');assert.deepEqual(f.must.map(v=>v.key),['scope','type','decision_year','bench']);assert.equal(filterFor().must[1].match.value,'case')});
test('ordinary facts about riding in a car retrieve passenger authorities and both claim routes',()=>{
 const found=findAuthorities('A driver was driving a car and a woman was sitting in it. Her husband owned the car and it crashed into a tree. Is she eligible for compensation?');
 for(const id of ['pushpabai','balakrishnan','passi','sukumarbai','mva-164','mva-166']) assert.ok(found.some(item=>item.id===id),id);
});
test('conditional passenger analysis cites both claim routes even when generation is unavailable',()=>{
 const question='I was riding in my husband’s car as a passenger when it crashed into a tree. Can I claim compensation?';
 const authorities=findAuthorities(question).map((item,index)=>({authorityId:item.id,id:index+1}));
 const result=conditionalResearch(question,authorities);
 assert.ok(result.claims.some(claim=>/Section 166/.test(claim.text)));
 assert.ok(result.claims.some(claim=>/₹2.5 lakh/.test(claim.text)));
 assert.ok(result.claims.some(claim=>/Sukumarbai/.test(claim.text)));
 assert.ok(result.missing.some(item=>/policy/.test(item)));
 assert.ok(result.claims.every(claim=>claim.references.every(ref=>authorities.some(item=>ref===`S${item.id}`))));
});
