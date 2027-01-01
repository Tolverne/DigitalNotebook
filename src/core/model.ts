export type Paper = 'blank' | 'lined' | 'grid' | 'axes'
export type Tool = 'pen' | 'highlight' | 'eraser' | 'select'
export type Point = { x: number; y: number; pressure: number; t: number }
export type Stroke = { id: string; color: string; width: number; tool: 'pen' | 'highlight'; points: Point[] }
export type AssetRef = { id: string; name: string; mime: string; size: number }
export type Page = {
  id: string; title: string; kind: 'canvas' | 'text' | 'video' | 'audio' | 'link';
  body: string; paper: Paper; width: number; height: number; strokes: Stroke[];
  background?: AssetRef; media?: AssetRef; url?: string
}
export type LessonEvent = { at: number; kind: 'page' | 'bookmark'; pageId: string; label: string }
export type Recording = { id: string; name: string; mime: string; started: number; duration: number; status: 'recording' | 'complete' | 'interrupted'; events: LessonEvent[] }
export type Notebook = { version: 1; id: string; title: string; type: 'notebook' | 'lesson'; updated: number; pages: Page[]; recordings: Recording[] }
export const uid = () => crypto.randomUUID()
export const makePage = (kind: Page['kind'] = 'canvas', title = ''): Page => ({
  id: uid(), title: title || (kind === 'canvas' ? 'New page' : kind === 'text' ? 'Notes' : kind === 'link' ? 'Resource link' : kind === 'video' ? 'Video' : 'Audio'),
  kind, body: '', paper: 'grid', width: 1200, height: 850, strokes: []
})
export const makeNotebook = (title: string, type: Notebook['type'] = 'notebook'): Notebook => ({
  version: 1, id: uid(), title: title.trim() || 'Untitled notebook', type, updated: Date.now(),
  pages: [makePage('canvas', 'Page 1')], recordings: []
})
export function reorder<T>(items: T[], from: number, to: number): T[] {
  if (from < 0 || to < 0 || from >= items.length || to >= items.length || from === to) return items
  const next = [...items]
  next.splice(to, 0, next.splice(from, 1)[0])
  return next
}
export const allowedLink = (raw: string): string | undefined => {
  try { const url = new URL(raw); return ['https:', 'http:'].includes(url.protocol) ? url.href : undefined } catch { return undefined }
}
export function formatDuration(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}
export const refsFor = (book: Notebook) => [...new Map(book.pages.flatMap(p=>[p.background,p.media]).filter((a): a is AssetRef => !!a).map(a=>[a.id,a])).values()]
export const fileName = (name: string) => name.trim().replace(/[^\p{L}\p{N}._ -]/gu, '_').slice(0,100) || 'notebook'
