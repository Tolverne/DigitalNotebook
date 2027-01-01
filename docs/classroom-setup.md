# Connected classroom setup (M3–M4)

## Local demonstration

Use Node 22.13 or newer. Pull the merged branch and run:

```sh
npm ci
npm run classroom:demo
```

Open another terminal:

```sh
npm run dev
```

The demo launches the actual Worker code in the local Cloudflare runtime (Miniflare) at http://127.0.0.1:8787. Its server database is temporary and its setup key is deliberately public test data. Do not use it for real student work. It is available only on localhost.

1. Visit http://127.0.0.1:5173, press **Classroom**, enter `http://127.0.0.1:8787`, then connect.
2. Expand **Teacher setup** and enter the demo-only key `local-automated-test-key-only-123456`. A cryptographic device key is created locally and the teacher remains recognised on reconnect.
3. Create a class. Choose a registration opening time or leave it blank to open now. Choose a duration and maximum registrations, then **Open registration**.
4. Use the projected join code (with QR) or copy an invite link. In a separate browser profile/private window, connect to the same demo server and enter the code. Show the random student label to the teacher, then approve the registration in the teacher roster. Multiple tabs in one profile share a device identity and cannot simulate different students.
5. On the teacher device, return to the notebook and open an ink, imported image or PDF page. Open Classroom, press **Start live canvas**, then continue teaching in the notebook. Completed pen strokes, erasures, moves and selected canvas pages in the same notebook broadcast automatically. A student's Follow teacher view updates and allows pausing/resuming the view.
6. Press **Give students a copy** to create an activity from the current canvas. The student can draw an independent overlay, ask for help or mark finished. The teacher can inspect each thumbnail, open a full response, explicitly share an anonymous solution, and save working into the current notebook.
7. End the activity and stop live sharing when finished. The teacher can revoke a device or issue a single-use recovery code. Redeeming the code on a new device transfers the original student identity and removes the previous device's access.
8. Export a local roster backup before moving devices or clearing storage. Names are never transmitted to the service. Removing a class from the service does not remove students' local notebooks or local roster backups.

For a persistent development database rather than the temporary demo, copy `.dev.vars.example` to `.dev.vars`, replace its placeholder with a private random secret of at least 24 characters, and use `npm run classroom:dev` (Wrangler local development). The private file and local Worker storage are gitignored.

## Deploy the optional service

GitHub Pages continues to host the frontend. Deployment requires your own Cloudflare account/authorisation. No Cloudflare credentials are included in the repository.

From the repository after merging:

```sh
npm ci
npx wrangler login
npm run classroom:deploy
```

Wrangler will print the public HTTPS Worker address, typically `https://digital-notebook-classroom.<your-workers-subdomain>.workers.dev`. Generate a private, high-entropy setup key:

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
npx wrangler secret put TEACHER_SETUP_KEY
```

Paste the generated key into the Wrangler secret prompt. Keep it privately for teacher recovery; never paste it into GitHub, a student invite, or the frontend build variables. The setup key is checked server-side and is not saved by the app. Each deployment supports one teacher device at a time (authorising a replacement device revokes the old teacher).

1. Open the deployed GitHub Pages app and Classroom. Paste the actual Worker HTTPS origin and connect.
2. Expand Teacher setup and enter the private setup key once.
3. Create a class and display its invite. Students can scan the QR or open the copied link (the URL contains only the service origin and temporary enrolment code). If entering a code manually, they also need the service origin.
4. Optionally set the repository Actions **variable** `CLASSROOM_SERVER` to the public Worker HTTPS address. The Pages workflow embeds this non-secret default for new students; redeploy Pages with the workflow. Existing students remember their service address in their browser.

The Worker allows WebSocket connections only from the exact origins in `wrangler.jsonc`. By default the deployed service allows `https://tolverne.github.io`. A dedicated classroom hostname is preferable for real student data, because GitHub Pages project paths on the same hostname share one browser origin (and thus browser storage access). If you give the Pages app a dedicated custom domain, update `CLIENT_ORIGINS` with that HTTPS origin and redeploy the Worker. Allowlist origins at the hostname level, not the pathname. Local dev/test allow localhost explicitly; production does not by default.

Optionally, the **Deploy classroom service** GitHub Actions workflow can deploy reviewed main-branch code on a manual trigger if the repository owner supplies `CLOUDFLARE_API_TOKEN` (Worker deployment permission) and `CLOUDFLARE_ACCOUNT_ID` as GitHub Actions secrets. Configure the teacher setup secret separately with Wrangler. Do not put the teacher key into the Pages workflow.

## Security and scope

- The browser stores a non-extractable Web Crypto P-256 private key per classroom service origin in IndexedDB. The public key and a unique server challenge are used to authenticate the socket. There are no student accounts, passwords or long-lived access tokens in URLs. The server maps the public-key fingerprint to approved random member IDs. A student must be approved before live content or activity working is available.
- The Worker checks the browser origin, teacher authority, class membership, registration window and capacity, response activity ID, data sizes and types. It enforces global registration/setup attempt rate limits. A second window with the same device closes the old socket. Recovery codes are valid ten minutes and single use. The teacher can revoke or delete a class.
- Class IDs, class titles, random member IDs, public-key fingerprints, enrolment windows and live work are stored in the service; local student names are not. Live pages time out after four hours of inactivity. Individual activities and temporary student working expire four hours after creation, or immediately when ended/replaced/deleted. A teacher can export copies locally. Cloud provider backups/recovery may retain data according to provider policy.
- Live page snapshots are bounded: up to roughly 380 KB of encoded ink and 400 KB for a compressed background. Large pages need to be split. Completed-stroke snapshots are shared, with background transferred on page changes. The activity starts with the teacher canvas as an immutable underlay. Only student ink is erased/changed. Student responses are visible only to that student and the teacher, except explicit anonymous projection. Inspect handwriting before projecting because a response could itself include identifying information.
- Live working is not a formal homework submission. Drafts are autosaved in IndexedDB and resent on reconnection while the same activity is active. If an activity has ended, save the work to the notebook before leaving when possible. Teacher videos, audio recordings and full lesson replay remain local at this stage. Full resource distribution and asynchronous homework are subsequent scope.
- The service is a small-class proof of concept with limits of 30 classes per deployment, 64 identities per class (including revoked members), and 200 sockets. The exact Cloudflare plan quotas and actual classroom traffic should be checked before school-wide use. No load test with a full class on a real school network has been performed.
- Use school-approved infrastructure and privacy arrangements before handling real student data. Use a dedicated teacher browser profile on a protected device, keep the private setup key and backups secure, and do not upload student or roster data to GitHub.

## Tests

```sh
npm run build
npm test
npx playwright install chromium
npm run test:e2e
```

Browser tests start a temporary Worker and the production Pages-path frontend, exercise separate browser profiles, and test origin checks, registration windows, membership, revocation, live ink, student working, protected teacher operations and anonymous sharing. No external deployment is required for these tests.
