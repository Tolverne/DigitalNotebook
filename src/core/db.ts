import type { AssetRef, Notebook } from './model'
import { uid } from './model'
const DB_NAME = 'digital-notebook-v1'
let pending: Promise<IDBDatabase> | undefined
function open() {
  return pending ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => {
      const db = req.result
      db.createObjectStore('books', {keyPath: 'id'})
      db.createObjectStore('assets', {keyPath: 'id'})
      db.createObjectStore('chunks', {keyPath: ['recordingId', 'index']})
      db.createObjectStore('settings')
    }
    req.onsuccess = () => {
      req.result.onversionchange = () => { req.result.close(); pending = undefined }
      resolve(req.result)
    }
    req.onerror = () => { pending = undefined; reject(req.error) }
    req.onblocked = () => { pending = undefined; reject(new Error('Close other Notebook tabs and try again.')) }
  })
}
type Asset = AssetRef & { blob: Blob }
type Chunk = { recordingId: string; index: number; blob: Blob }
async function request<T>(store: string, mode: IDBTransactionMode, op: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode)
    const req = op(tx.objectStore(store))
    tx.oncomplete = () => resolve(req.result)
    tx.onabort = tx.onerror = () => reject(tx.error || req.error || new Error('Could not save locally.'))
  })
}
export const getBooks = () => request<Notebook[]>('books', 'readonly', s=>s.getAll())
export const putBook = (book: Notebook) => request('books','readwrite',s=>s.put(book))
export const removeBook = (id: string) => request('books','readwrite',s=>s.delete(id))
export const getAsset = async (id: string): Promise<Blob | undefined> => (await request<Asset | undefined>('assets','readonly',s=>s.get(id)))?.blob
export async function saveAsset(blob: Blob, name: string): Promise<AssetRef> {
  const ref = { id: uid(), name, mime: blob.type, size: blob.size }
  await request('assets','readwrite',s=>s.put({...ref,blob}))
  return ref
}
export const saveChunk = (recordingId: string, index: number, blob: Blob) => request('chunks','readwrite',s=>s.put({recordingId,index,blob}))
export async function readChunks(recordingId: string, mime: string) {
  const range = IDBKeyRange.bound([recordingId, 0],[recordingId, Number.MAX_SAFE_INTEGER])
  const chunks = await request<Chunk[]>('chunks','readonly',s=>s.getAll(range))
  return new Blob(chunks.sort((a,b)=>a.index-b.index).map(c=>c.blob),{type:mime})
}
export async function deleteChunks(recordingId: string) {
  const range = IDBKeyRange.bound([recordingId, 0],[recordingId, Number.MAX_SAFE_INTEGER])
  await request('chunks','readwrite',s=>s.delete(range))
}
export async function localDeviceId(): Promise<string> {
  const existing = await request<string | undefined>('settings','readonly',s=>s.get('deviceId'))
  if(existing) return existing
  const id = uid()
  await request('settings','readwrite',s=>s.put(id,'deviceId'))
  return id
}
export async function importAtomic(book: Notebook, assets: Asset[], chunks: Chunk[]) {
  const db=await open()
  await new Promise<void>((resolve,reject)=>{
    const tx=db.transaction(['books','assets','chunks'],'readwrite')
    tx.oncomplete=()=>resolve()
    tx.onabort=tx.onerror=()=>reject(tx.error || new Error('Import failed'))
    for(const asset of assets) tx.objectStore('assets').put(asset)
    for(const chunk of chunks) tx.objectStore('chunks').put(chunk)
    tx.objectStore('books').put(book)
  })
}
// Deliberately keep assets until their last reference is gone across all books.
export async function collectUnusedAssets() {
  const db=await open()
  await new Promise<void>((resolve,reject)=>{
    const tx=db.transaction(['books','assets'],'readwrite')
    const books=tx.objectStore('books').getAll()
    books.onsuccess=()=>{
      const keep=new Set((books.result as Notebook[]).flatMap(b=>b.pages.flatMap(p=>[p.background?.id,p.media?.id])))
      const cursor=tx.objectStore('assets').openCursor()
      cursor.onsuccess=()=>{ const c=cursor.result; if(c){if(!keep.has(String(c.key))) c.delete(); c.continue()} }
    }
    tx.oncomplete=()=>resolve()
    tx.onabort=tx.onerror=()=>reject(tx.error || new Error('Cleanup failed'))
  })
}

// Connection settings, non-extractable signing keys, local roster and drafts
// use the existing settings store; no database migration or notebook reset.
export const getSetting = <T>(key:string) => request<T | undefined>('settings','readonly',s=>s.get(key))
export const putSetting = <T>(key:string,value:T) => request('settings','readwrite',s=>s.put(value,key))
export async function getOrCreateSetting<T>(key:string,create:()=>Promise<T>):Promise<T>{
  const current=await getSetting<T>(key);if(current!==undefined)return current
  const candidate=await create(),db=await open()
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('settings','readwrite'),store=tx.objectStore('settings'),req=store.get(key)
    let result:T=candidate
    req.onsuccess=()=>{if(req.result!==undefined)result=req.result as T;else store.put(candidate,key)}
    tx.oncomplete=()=>resolve(result);tx.onerror=tx.onabort=()=>reject(tx.error||new Error('Could not save local settings.'))
  })
}
