# Architecture

## Project goals

A standalone classroom notebook served via GitHub Pages. Use local browser storage, an offline-capable application shell and a common page/ink model with optional connected classroom features layered over the same page and ink engine.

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
| src/App.tsx | Workspace navigation, edits, save queue, notebook/lesson organisation, classroom connection |
| src/classroom | Shared protocol, cryptographic device key, WebSocket client, registration dashboard, live page and independent student working |
| server/index.ts | Cloudflare Worker origin gate and SQLite-backed Durable Object, authentication and classroom state |
| scripts/offline.mjs | Generate a versioned, scope-specific pre-cache manifest and service worker |
| .github/workflows/pages.yml | Build, test, package and deploy static files |

## Storage

A Notebook contains a UUID, type, title, last update, pages and recording metadata. Each Page carries an independent UUID, kind, size in logical canvas coordinates, notes, paper type, ink strokes and optional media/background reference. Each stroke has its own UUID; points include position, pressure and a wall-clock timestamp. Canvas display scales independently of its stored dimensions.

IndexedDB holds books, assets, settings and recording chunks in separate stores. Changes are queued in order, and the UI indicates transaction completion or failure. A notebook backup includes referenced attachments and recorded audio, then imports with fresh book/page/asset/recording identifiers to preserve existing notebooks. Backups are user-visible JSON and are not encrypted; treat them as private files.

Recording chunks are keyed by recording ID and chunk index. Each recording has a start time, media format, duration, status and page/bookmark timeline. An unfinished recording is marked interrupted on reopening.

In standalone mode the frontend sends no notebook content to a backend. When the teacher explicitly starts live sharing or an activity, only the selected page and subsequent committed ink changes are sent to the classroom service. Student activity ink/status goes to the assigned class teacher. Static hosting providers may receive normal network request metadata. External resource links only open when requested. The service worker caches the production application and local dependencies, including PDF.js modules and fonts. Imported files are saved in IndexedDB and never written into the service worker cache.

## Future connection points

M3 issues a random class-scoped student ID after time-limited registration and teacher approval. The device proves possession of a non-extractable origin-specific private key on each socket connection. M4 broadcasts selected canvas snapshots and committed ink updates, stores one temporary working activity per class, accepts student ink/status only from approved members, and optionally projects an anonymous solution. M5 can version immutable submitted documents and associate feedback layers. M6 will use audio bookmarks and timestamped canvas events to generate review notes and eventually reconstruct the lesson timeline. Full playback will need additional explicit add/erase/move/page events, not just the final strokes.

Cloudflare Workers and a SQLite-backed Durable Object provide the optional connected service. Deploy independently of the GitHub Pages app. Public code contains no production secrets or student data; cloud credentials and private records must never be stored in the Pages build. See classroom setup for operating limits and trust boundaries.
