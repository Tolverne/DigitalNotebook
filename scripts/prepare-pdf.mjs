import { cp } from 'node:fs/promises'
for(const folder of ['cmaps','standard_fonts','wasm'])await cp('node_modules/pdfjs-dist/'+folder,'public/pdf-assets/'+folder,{recursive:true})
await cp('node_modules/pdfjs-dist/LICENSE','public/pdf-assets/LICENSE')
