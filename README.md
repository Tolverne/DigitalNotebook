# Digital Notebook

A lightweight, local-first classroom notebook and lesson studio. M0–M2 require no accounts, no backend, and no student information in GitHub. The app runs on GitHub Pages, or locally for development.

## Try the application

After the first PR has been merged, go to **Settings → Pages** in this repository and set **Source** to **GitHub Actions**. Run the workflow **Check and deploy Digital Notebook** if the first deployment has not already started. The expected project URL is [https://tolverne.github.io/DigitalNotebook/](https://tolverne.github.io/DigitalNotebook/).

Development requires Node 22.13+ (Node 22 LTS recommended).

```sh
npm ci
npm test
npm run build
npm run dev
```

The development server is at http://127.0.0.1:5173. For PWA/offline testing use the production build with `npm run preview` (normally http://127.0.0.1:4173). For deployment-path browser tests, run `npx playwright install chromium` then `npm run test:e2e` after building.

## First classroom trial

1. Open the app in Chrome or Edge. Install it from your browser or the install icon, where offered.
2. Click **+** beside Notebooks and create a **New lesson** or **New notebook**. Rename it at the top.
3. Write with a stylus or mouse. Pen-only mode ignores finger touches on the drawing surface; turn it off to draw with a finger. Use the paper selector, colour, pen width, highlighter, stroke eraser, selection/move, undo and redo.
4. Use **Add page** to insert more ink pages, text notes, a PNG/JPEG/WebP/GIF, PDF pages, audio/video files, or a web link. PDF pages become independent annotation backgrounds. Select a page range for long PDFs (max 40 pages at a time).
5. Use **Present** to hide the notebook navigation while keeping drawing and page navigation available. Use **Exit** or Escape to return. Ctrl/Cmd+Z and Shift+Ctrl/Cmd+Z undo and redo while editing.
6. Open **Audio**, then **Record lesson**. Permit the microphone if school policy permits recording. Pause, bookmark explanations, navigate pages, then stop. Play the audio and click bookmarks to seek and return to their pages. Download the audio separately if desired.
7. Export a PDF of the notebook or an editable **.dnb.json** backup. The editable backup includes local attachments, pen strokes, and recorded audio. Import it on another device via the + or Export menu; it restores a new copy.
8. Test offline after the first production load has finished caching. Settings indicates whether the application shell is ready. Close or refresh once if needed.

## Milestones

| Milestone | Included |
| --- | --- |
| M0 | GitHub Pages workflow, PWA manifest/install icons, offline app shell, local database and device UUID, architecture, backup and recovery |
| M1 | Multipage vector ink, pen pressure, four paper types, eraser/highlighter, stroke move, undo/redo, autosave, PDF/image backgrounds, reorder/duplicate/delete, PDF export, presentation |
| M2 | Ordered lesson pages, maths text (KaTeX), local video/audio and web links, local microphone recording, pause/resume, audio bookmarks and page navigation |

## Local storage and limitations

- This is a standalone proof of concept. There is no class registration, cross-device live broadcast, student upload endpoint, homework or feedback sync yet (M3–M5).
- IndexedDB keeps documents, strokes, attachments and recording chunks on the current browser profile and website origin. It may be cleared by the browser or school device management. Export regular backups and keep one editing window open to avoid competing writes.
- The local UUID is for future device registration and does not authenticate a student. It can be reset by clearing site data. Future access must use a separate server credential.
- Uploaded PDFs are rasterised for annotation and PDF export. The original searchable/vector text, links and forms are not preserved. Image backgrounds are likewise rasterised. PDF export includes ink and plain text/links/media labels; editable backups preserve all available multimedia. Mathematical source is rendered in-app and exported as plain text.
- The application stores audio locally in chunks, normally every four seconds. An interrupted recording may be incomplete or unplayable depending on the browser codec. Stop recordings before closing or exporting backups. Page events and bookmarks are stored alongside audio. Full canvas replay and automatic transcription/note generation are planned in M6. Raw pen samples already carry wall-clock timestamps.
- Native video/audio playback depends on browser codec support. Web links require internet access. Import limits are 80 MB per PDF, 40 PDF pages per import, 150 MB per audio/video and 350 MB per backup; manage long recordings and large backups accordingly.
- Browser storage and recording permission depend on school policies and platform. Use a school-approved device/profile, use a teacher microphone, obtain required permissions, and do not commit any private content or backups to this public repository.
- Pen-only mode rejects touch input while allowing mouse and stylus. Hardware palm rejection, latency, codecs and PWA installation still need testing on actual classroom devices.

See [architecture](docs/architecture.md) and [roadmap](docs/roadmap.md).
