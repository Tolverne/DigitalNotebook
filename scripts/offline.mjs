import { readdir, readFile, writeFile, cp } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { createHash } from 'node:crypto'
const dist='dist'
for(const folder of ['cmaps','standard_fonts','wasm']){
  await cp(join('node_modules/pdfjs-dist',folder),join(dist,'pdf-assets',folder),{recursive:true})
}
await cp('node_modules/pdfjs-dist/LICENSE',join(dist,'pdf-assets','LICENSE'))
await writeFile(join(dist,'.nojekyll'),'')
async function walk(dir){const result=[];for(const entry of await readdir(dir,{withFileTypes:true})){const path=join(dir,entry.name);if(entry.isDirectory())result.push(...await walk(path));else if(entry.name!=='sw.js')result.push(path)}return result}
const files=(await walk(dist)).sort()
const hash=createHash('sha256');for(const file of files){hash.update(file);hash.update(await readFile(file))}
const version=hash.digest('hex').slice(0,16)
const paths=files.map(f=>'./'+relative(dist,f).replaceAll('\\','/'))
// Scope-specific cache names prevent different notebook deployments from deleting each other's caches.
const source=`
const PREFIX='digital-notebook:'+self.registration.scope+':';
const CACHE=PREFIX+${JSON.stringify(version)};
const FILES=${JSON.stringify(paths)};
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(async cache=>{
  // Include deferred PDF export/import, fonts and PDF rendering resources.
  for(let i=0;i<FILES.length;i+=20)await cache.addAll(FILES.slice(i,i+20));
})));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const key of await caches.keys())if(key.startsWith(PREFIX)&&key!==CACHE)await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  const req=event.request,url=new URL(req.url);
  if(req.method!=='GET'||!url.href.startsWith(self.registration.scope))return;
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    if(req.mode==='navigate'){return (await cache.match('./index.html'))||fetch(req)}
    return (await cache.match(req))||fetch(req);
  })());
});
`
await writeFile(join(dist,'sw.js'),source)
console.log('Offline build',version,files.length,'files')
