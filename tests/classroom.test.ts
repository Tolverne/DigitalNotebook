import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomCode,normalizeCode,joinAllowed,validWindow,endpoint,validatePage,validateInk,base64url,unbase64url,publicPart,challengeText,fingerprint} from '../src/classroom/protocol.ts'
test('registration windows enforce time and class size',()=>{
  const now=Date.now(),w={code:'ABCD2345',opens:now-1000,closes:now+10000,limit:2}
  assert.equal(joinAllowed(w,1,now),true)
  assert.equal(joinAllowed(w,2,now),false)
  assert.equal(joinAllowed(w,0,w.closes),false)
  assert.equal(joinAllowed(w,0,w.opens-1),false)
  assert.equal(validWindow(now,now+60000,64,now),true)
  assert.equal(validWindow(now,now+60000,65,now),false)
  assert.equal(validWindow(now+10000,now,30,now),false)
})
test('server URL only allows secure origins or local development',()=>{
  assert.equal(endpoint('https://example.org/'),'https://example.org')
  assert.equal(endpoint('http://localhost:8787'),'http://localhost:8787')
  for(const url of ['http://example.org','https://secret@example.org/','https://example.org/path','https://example.org/?token=secret'])assert.throws(()=>endpoint(url))
})
test('class codes are eight unambiguous characters',()=>{
  for(let i=0;i<20;i++)assert.match(randomCode(),/^[A-HJ-NP-Z2-9]{8}$/)
  assert.equal(normalizeCode('ab-CD 2345'),'ABCD2345')
})
test('server validates and strips unrelated page data',()=>{
  const p={id:crypto.randomUUID(),title:'Page',body:'test',paper:'grid',width:1200,height:850,strokes:[],studentName:'Private'}
  assert.deepEqual(validatePage(p),{id:p.id,title:p.title,body:p.body,paper:p.paper,width:p.width,height:p.height,strokes:[]})
  assert.throws(()=>validatePage({...p,backgroundData:'data:image/svg+xml;utf8,<svg/>'}))
  assert.throws(()=>validatePage({...p,width:100000}))
  assert.throws(()=>validateInk([{id:crypto.randomUUID(),color:'red',width:4,tool:'pen',points:[]}]))
})
test('device key challenge proof and stable fingerprint',async()=>{
  const pair=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify'])
  const pub=publicPart(await crypto.subtle.exportKey('jwk',pair.publicKey))
  assert.equal(pair.privateKey.extractable,false)
  const sig=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},pair.privateKey,challengeText('a'))
  assert.equal(await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},pair.publicKey,unbase64url(base64url(sig)),challengeText('a')),true)
  assert.equal(await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},pair.publicKey,unbase64url(base64url(sig)),challengeText('b')),false)
  assert.equal(await fingerprint(pub),await fingerprint(pub))
})
