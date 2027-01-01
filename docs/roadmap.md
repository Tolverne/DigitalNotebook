# Roadmap

| Milestone | Scope | State |
| --- | --- | --- |
| M0 | Repository, local persistence, installable PWA, offline shell, local device ID | Implemented |
| M1 | Notebook and stylus canvas, document annotation, PDF and backup export | Implemented |
| M2 | Lesson authoring, text and media resources, local recording and bookmarks | Implemented |
| M3 | Teacher authority, timed enrolment code/QR, unique student registration, local name mapping, device recovery/revocation | Implemented (optional Worker) |
| M4 | Live teacher canvas, per-student working, classroom activity monitoring, temporary response synchronisation and safe anonymous sharing | Implemented (optional Worker) |
| M5 | Assignments, offline submission queue, authenticated receipts, teacher marking, feedback and correction book | Planned |
| M6 | Local transcription, event-complete lesson replay, reviewed lesson notes and searchable course archive | Planned |

M0–M2 remain local-only when the optional service is not connected. M3–M4 implement the connected classroom. Confirm reliable behaviour and school approval on classroom devices before deploying with real student data. Remain account-free for students; the server authorises cryptographic device identities through time-limited enrolment. Keep roster names on the teacher device, and treat pseudonymous student documents as private information.
