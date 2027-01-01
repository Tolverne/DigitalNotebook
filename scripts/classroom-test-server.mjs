import { build } from 'esbuild'
import { Miniflare,convertV4MiniflareOptions } from 'miniflare'
import { mkdtemp,rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const dir=await mkdtemp(join(tmpdir(),'digital-notebook-test-'))
const scriptPath=join(dir,'worker.mjs')
await build({entryPoints:['server/index.ts'],outfile:scriptPath,bundle:true,format:'esm',platform:'neutral',target:'es2022',external:['cloudflare:workers']})
const mf=new Miniflare(convertV4MiniflareOptions({
  modules:true,scriptPath,modulesRoot:dir,compatibilityDate:'2026-12-01',host:'127.0.0.1',port:8787,
  durableObjects:{CLASSROOM:{className:'Classroom',useSQLite:true}},
  bindings:{CLIENT_ORIGINS:'http://127.0.0.1:4173,http://localhost:4173,http://127.0.0.1:5173,http://localhost:5173',TEACHER_SETUP_KEY:'local-automated-test-key-only-123456'},
  durableObjectsPersist:join(dir,'storage')
}))
await mf.ready
console.log('Classroom test service ready')
const stop=async()=>{await mf.dispose();await rm(dir,{recursive:true,force:true});process.exit(0)}
process.on('SIGINT',stop);process.on('SIGTERM',stop)
