# Digital Notebook

A lightweight, local-first classroom notebook and lesson studio. The standalone notebook needs no accounts or backend. M3–M4 add an optional classroom service for timed registration, live canvases and student working. The app still runs on GitHub Pages and keeps private notebooks and teacher roster names on the device.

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
4. Use the prominent **Import PDF** or **Import image** buttons under the notebook title to import annotated backgrounds. **PDF page range** lets you select a subset (max 40 pages at a time). Use **More content** or **Add page** for text notes, audio/video files and web links.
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
| M3 | Timed classroom enrolment and approval, per-service cryptographic device identity, local roster, invite links/QR, device recovery and revocation |
| M4 | Teacher page broadcasting, follow/pause, independent student canvas and statuses, response thumbnails, anonymous sharing, local copies and reconnection |

## Connected classroom (M3–M4)

The **Classroom** button is in the main toolbar. The student-facing website remains GitHub Pages. A separate optional Cloudflare Worker with a SQLite-backed Durable Object performs live communication and authorisation. See [classroom setup](docs/classroom-setup.md) for the exact local demonstration and deployment steps.

To trial locally without a Cloudflare account, open two terminals in the repository:

```sh
npm ci
npm run classroom:demo
```

```sh
npm run dev
```

Open http://127.0.0.1:5173, open Classroom and connect to `http://127.0.0.1:8787`. In Teacher setup, authorise the demo using `local-automated-test-key-only-123456`. This key and temporary service are for local testing only. Use a separate browser profile or private window for each simulated student; multiple windows in the same profile share the device key. Restarting the demo clears its server data. To retain local server data, use `npm run classroom:dev` with a private `.dev.vars` file.

For the actual school trial, deploy your own Worker and set a strong teacher setup secret first. GitHub Pages remains usable even if the optional service is unavailable.

## Local storage and limitations

- Class registration and live classroom functionality need the optional service. Homework, asynchronous submissions, returned feedback and longitudinal assessment records remain planned for M5. Live student working is temporary, with a four-hour server expiry and teacher-controlled clearing. Save any needed working to local notebooks first.
- IndexedDB keeps documents, strokes, attachments and recording chunks on the current browser profile and website origin. It may be cleared by the browser or school device management. Export regular backups and keep one editing window open to avoid competing writes.
- The notebook device UUID is informational. Classroom authority uses a separate per-server non-extractable P-256 signing key stored in IndexedDB. Students enter a code for initial approval, then reconnect automatically. Clearing browser data loses the key; the teacher can reissue a student ID using a single-use code. Keep a protected local roster backup.
- Uploaded PDFs are rasterised for annotation and PDF export. The original searchable/vector text, links and forms are not preserved. Image backgrounds are likewise rasterised. PDF export includes ink and plain text/links/media labels; editable backups preserve all available multimedia. Mathematical source is rendered in-app and exported as plain text.
- Live sharing updates on completed pen strokes and selected canvas pages in the shared notebook; live imported backgrounds are compressed JPEGs. The response canvas keeps teacher content separate from student ink. Full continuous pen replay, video streaming and homework submissions are outside M4. Use fresh pages if the live ink size limit is reached.
- The application stores audio locally in chunks, normally every four seconds. An interrupted recording may be incomplete or unplayable depending on the browser codec. Stop recordings before closing or exporting backups. Page events and bookmarks are stored alongside audio. Full canvas replay and automatic transcription/note generation are planned in M6. Raw pen samples already carry wall-clock timestamps.
- Native video/audio playback depends on browser codec support. Web links require internet access. Import limits are 80 MB per PDF, 40 PDF pages per import, 150 MB per audio/video and 350 MB per backup; manage long recordings and large backups accordingly.
- Browser storage and recording permission depend on school policies and platform. Use a school-approved device/profile, use a teacher microphone, obtain required permissions, and do not commit any private content or backups to this public repository.
- Pen-only mode rejects touch input while allowing mouse and stylus. Hardware palm rejection, latency, codecs and PWA installation still need testing on actual classroom devices.

See [architecture](docs/architecture.md) and [roadmap](docs/roadmap.md).
