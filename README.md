# PDF to HDM frontend

React and Vite workspace for sign-in, PDF selection and bulk upload, progress, document review, exports and administration. [Backend repository](https://github.com/OneSmarterInc/PDF_TO_HDM_Backend)

## Local checks

Use Node.js 24 or newer.

```sh
npm ci
npm test
npm run lint
npm run typecheck
npm run build
```

The output is `dist/`. The focused type check covers the public API base resolver. The date-format regression tests moved with the original frontend assets.

After building, run `node test/logout-browser.mjs` for isolated browser checks of logout cancellation, failed requests, retry, session cleanup, and the Vercel security policy. Set `PLAYWRIGHT_CHANNEL=chrome` to use an installed Chrome, or install Playwright Chromium. This test uses synthetic API responses and does not access real accounts.

For development, copy `.env.example` to `.env.local`. Set `API_PROXY_TARGET` to your own running backend origin, then run `npm run dev` or `npm run preview` to serve a completed build. Set the backend's `APP_ORIGIN` to the exact browser origin printed by Vite. The proxy preserves the browser's Host and Origin. The frontend contains no runtime database, OCR provider or user secrets.

## Connection contract

During extraction, the reader displays provisional fields and a per-field background-verification message. It polls compact progress and refreshes field snapshots when `previewRevision` changes. Pending verification is not counted as Needs review. Editing and exports remain disabled until completion; checked fields replace provisional values as background readers finish. Deploy the matching backend to enable progressive results.

Set `VITE_API_BASE_URL` at build time. The production default is the same-origin path `/api`. Route `/api` and `/api/*` to the backend, and other paths to the frontend. The frontend uses that base for API requests, thumbnails, original PDFs and downloads. Session cookies remain HTTP-only and writes include the backend-issued CSRF token.

For an explicitly approved separate HTTPS API host, set `VITE_API_BASE_URL` to its HTTPS URL ending in `/api`, set the backend's `API_ORIGIN` to the API origin, and allow the exact frontend origin through `FRONTEND_ALLOWED_ORIGINS`. This option requires same-site HTTPS hostnames so the existing Strict cookie remains usable. The container builds CSP for that API host. Neither CORS nor the frontend UI grants access to backend data. The preferred AWS route uses one public origin and no browser CORS.

## Container and staging

### Vercel frontend

`vercel.json` applies security headers to every route and keeps SPA rewrites. Its content security policy allows the production API origin `https://p2dbackend.onesmarter.com` for requests and document images. If `VITE_API_BASE_URL` changes to another host, update both `connect-src` and `img-src` in that policy before deploying. Provider API keys are submitted to the backend; the browser does not need direct access to provider APIs.

Header changes require a new Vercel deployment. After deployment, inspect the response headers on `/portal` and verify login, uploads, document previews, and downloads against the configured API host. Vercel supplies HTTPS/HSTS; the container's separate header configuration remains in `deploy/nginx.conf`.

```sh
docker build --platform linux/amd64 --build-arg VITE_API_BASE_URL=/api -t pdf-to-hdm-frontend .
```

The image serves the SPA on port 8080 as an unprivileged user. Its `/healthz` checks only the frontend. `deploy/aws-cloudformation.json` deploys the frontend ECS service using a digest-pinned image and the backend stack's shared HTTPS listener and cluster outputs. The frontend target group probes its own `/healthz`. Listener priority 100 sends the remaining paths to the frontend. The backend's priority 10 owns `/api`. Test or deploy the backend first, then deploy the frontend and run the synthetic browser integration against the public entry point.

To run the browser integration, use a fresh synthetic environment with a default OCR API provider or connected keys for both test users. Use two ordinary users without pending password changes and three distinct synthetic PDF paths. Run `npx playwright install chromium` if Chromium is not already available. Supply the values through the local environment:

| Variable | Purpose |
| --- | --- |
| `TEST_URL` | Frontend origin that routes `/api` to the tested backend |
| `TEST_USER`, `TEST_PASSWORD` | First disposable user's sign-in |
| `TEST_OTHER_USER`, `TEST_OTHER_PASSWORD` | Second disposable user for account isolation |
| `TEST_PDFS` | Three synthetic PDF paths separated by `\|` |
| `PLAYWRIGHT_CHANNEL` | Optional installed browser channel |

Run `npm run test:integration`. It exercises browser sign-in, single and bulk PDF upload and polling, all three reader records for detected text fields, previews, originals, XLSX download, invalid upload handling and cross-account denial. Use disposable data. Reusing the same user and PDFs can correctly trigger duplicate detection.

The frontend team owns the UI image, build-time public API configuration and browser verification. The AWS team owns listener rules and routing, ECR, the deployment revision and rollback. A frontend rollback can restore an earlier compatible UI digest without replacing the backend or database.
