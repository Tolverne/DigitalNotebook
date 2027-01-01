# Architecture

## Project goals

A standalone classroom notebook served via GitHub Pages. Use local browser storage, an offline-capable application shell and a common page/ink model before adding any communication infrastructure.

## Modules

| Module | Responsibility |
| --- | --- |
| src/core/model.ts | Versioned document model, identifiers, page types, timestamps |
| src/core/ink.ts | Device-independent coordinates, drawing, stroke distance and selection |
| src/core/db.ts | IndexedDB repository, local blobs, recording chunks, device ID, atomic restore |
| src/core/media.ts | Local file validation, image/PDF rendering, media metadata |
| src/core/export.ts | PDF snapshot generation, versioned editable backups |
| src/core/recording.ts | MediaRecorder lifecycle, durable audio chunks, pause/stop and timeline events |
| src/components | Canvas interaction, media and mathematical text, recording controls |
| src/App.tsx | Workspace navigation, edits, save queue, notebook/lesson organisation |
| scripts/offline.mjs | Generate a versioned, scope-specific pre-cache manifest and service worker |
| .github/workflows/pages.yml | Build, test, package and deploy static files |

## Storage

A Notebook contains a UUID, type, title, last update, pages and recording metadata. Each Page carries an independent UUID, kind, size in logical canvas coordinates, notes, paper type, ink strokes and optional media/background reference. Each stroke has its own UUID; points include position, pressure and a wall-clock timestamp. Canvas display scales independently of its stored dimensions.

IndexedDB holds books, assets, settings and recording chunks in separate stores. Changes are queued in order, and the UI indicates transaction completion or failure. A notebook backup includes referenced attachments and recorded audio, then imports with fresh book/page/asset/recording identifiers to preserve existing notebooks. Backups are user-visible JSON and are not encrypted; treat them as private files.

Recording chunks are keyed by recording ID and chunk index. Each recording has a start time, media format, duration, status and page/bookmark timeline. An unfinished recording is marked interrupted on reopening.

The frontend sends no application data to a backend. Static hosting providers may receive normal network request metadata. External resource links only open when requested. The service worker caches the production application and local dependencies, including PDF.js modules and fonts. Imported files are saved in IndexedDB and never written into the service worker cache.

## Future connection points

M3 will add an independently issued classroom ID and revocable private credentials. A transport interface will introduce server authorisation and a class registration service. M4 can broadcast ordered ink events and page snapshots, and M5 can version immutable submitted documents and associate feedback layers. M6 will use audio bookmarks and timestamped canvas events to generate review notes and eventually reconstruct the lesson timeline. Full playback will need additional explicit add/erase/move/page events, not just the final strokes.

Cloud hosting decisions are intentionally deferred. Public code contains no secrets or student data; cloud credentials and private records will never be stored in the Pages build.
