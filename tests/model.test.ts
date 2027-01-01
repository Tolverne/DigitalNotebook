import { test } from 'node:test'
import assert from 'node:assert/strict'
import { allowedLink, makeNotebook, makePage, reorder, formatDuration, refsFor, type Stroke } from '../src/core/model.ts'
import { distanceToSegment, hitStroke, moveStroke } from '../src/core/ink.ts'
test('a notebook starts with a uniquely identified canvas',()=>{
  const a=makeNotebook('  Maths '),b=makeNotebook('Maths','lesson')
  assert.equal(a.title,'Maths');assert.equal(a.version,1);assert.equal(b.type,'lesson')
  assert.notEqual(a.id,b.id);assert.notEqual(a.pages[0].id,b.pages[0].id)
  assert.equal(a.pages[0].kind,'canvas');assert.deepEqual(a.pages[0].strokes,[])
})
test('page ordering is immutable',()=>{const a=[1,2,3];assert.deepEqual(reorder(a,0,2),[2,3,1]);assert.deepEqual(a,[1,2,3]);assert.equal(reorder(a,4,0),a)})
test('links allow only ordinary web protocols',()=>{assert.equal(allowedLink('https://example.org'),'https://example.org/');assert.equal(allowedLink('javascript:alert(1)'),undefined);assert.equal(allowedLink('data:text/html,test'),undefined);assert.equal(allowedLink('broken'),undefined)})
test('duration formatting',()=>{assert.equal(formatDuration(65000),'1:05');assert.equal(formatDuration(0),'0:00')})
test('asset references are deduplicated',()=>{const b=makeNotebook('Test');const ref={id:'a',name:'x.png',mime:'image/png',size:8};b.pages=[{...makePage(),background:ref},{...makePage(),background:ref}];assert.deepEqual(refsFor(b),[ref])})
test('hit testing follows the full ink segment and respects bounds',()=>{
  const p=(x:number,y:number)=>({x,y,pressure:0.5,t:0})
  const s:Stroke={id:'s',tool:'pen',width:4,color:'#123456',points:[p(0,0),p(100,0)]}
  assert.equal(distanceToSegment(p(50,5),p(0,0),p(100,0)),5)
  assert.equal(hitStroke(s,p(50,4),3),true);assert.equal(hitStroke(s,p(50,20),3),false)
  const moved=moveStroke(s,10,20);assert.deepEqual(moved.points,[p(10,20),p(110,20)]);assert.deepEqual(s.points,[p(0,0),p(100,0)])
})
