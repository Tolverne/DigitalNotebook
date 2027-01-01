// Serve the actual production files below the intended GitHub Pages project path.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { resolve,extname } from 'node:path'
const root=resolve('dist'),prefix='/DigitalNotebook/'
const mimes={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.svg':'image/svg+xml','.wasm':'application/wasm','.woff2':'font/woff2','.woff':'font/woff'}
createServer(async(req,res)=>{
  try{
    const path=new URL(req.url,'http://localhost').pathname
    if(!path.startsWith(prefix)){res.writeHead(404).end();return}
    const file=resolve(root,decodeURIComponent(path.slice(prefix.length)||'index.html'))
    if(!file.startsWith(root+'/')){res.writeHead(403).end();return}
    res.writeHead(200,{'Content-Type':mimes[extname(file)]||'application/octet-stream'});res.end(await readFile(file))
  }catch{if(!res.headersSent)res.writeHead(404);res.end()}
}).listen(4173,'127.0.0.1')
