# Genius 360° result portal release

## Confirm the production sheet

The Hall Ticket production health check reported 315 selectable records, no duplicate identifiers, and valid Hall Ticket headers. Its response does not include the spreadsheet ID, tab name, or result headers. In the **existing production Hall Ticket Apps Script project**, open **Project Settings → Script Properties** and compare the exact `HALL_TICKET_SPREADSHEET_ID` and `HALL_TICKET_SHEET_NAME` with the approved source. The office identified the tab as `g-360 nikunj sir`. Resolve any difference with the office before enabling disclosure.

| Column | Office mapping | Verification |
| --- | --- | --- |
| B | StudentName | Copy the exact live row-1 text. |
| C | Standard | Copy the exact live row-1 text. |
| I | SeatNo | Confirm the sheet displays the complete identifier, including leading zeros. |
| P | Marks | Maximum 100 from the official exam pattern. |
| Q | Scholarship PR | Confirm the live spelling and display formatting. |
| R | Rank | Copy the exact live row-1 text. |

The six positions are fixed. The deployed adapter compares all six headers against the explicitly approved array and rejects student data reads if a header changes or a column moves. The `health` operation reads row 1 only and reports the exact spellings. Whitespace in headers is part of the comparison. For seat numbers, the value visible in the sheet is authoritative, so a leading zero lost in the sheet cannot be reconstructed by the portal.

## Deploy the signed, read-only adapter

1. In the approved Google account, create a standalone **Genius 360 Results** Apps Script project. Use an execution account that can read the same production spreadsheet. Copy [Code.gs](./Code.gs) and [appsscript.json](./appsscript.json). Turn on the manifest editor and enable the advanced Google Sheets API v4. If the script uses a standard Cloud project, enable the Google Sheets API there as well. The manifest grants only `spreadsheets.readonly`. [Google advanced services](https://developers.google.com/apps-script/guides/services/advanced)
2. Generate two distinct 32-byte secrets. Run the command twice and place the output in the corresponding private secret fields.

   ```sh
   node -p "require('node:crypto').randomBytes(32).toString('hex')"
   ```

3. Set the following **Script Properties** in the results project.

   | Property | Value |
   | --- | --- |
   | `RESULTS_SPREADSHEET_ID` | Exact existing `HALL_TICKET_SPREADSHEET_ID`. |
   | `RESULTS_SHEET_NAME` | Exact existing `HALL_TICKET_SHEET_NAME` after confirming the office's tab name. |
   | `RESULTS_SERVICE_SECRET` | First generated secret. Match the Vercel adapter secret. |
   | `RESULTS_APPROVED_HEADERS_JSON` | Initially leave unset. After verification, set the exact JSON array of six live header strings in B/C/I/P/Q/R order. |

4. Deploy as a **Web app** that executes as the deployer, with the organization's approved setting that permits calls from the website server. Where policy allows, use **Anyone**. Every operation requires a fresh HMAC signature. Copy the canonical `https://script.google.com/macros/s/…/exec` URL. [Apps Script web apps](https://developers.google.com/apps-script/guides/web)
5. Set `RESULTS_APPS_SCRIPT_URL` and `RESULTS_APPS_SCRIPT_SECRET` privately in a shell or an ignored `.env.local`. Run `node --env-file=.env.local integrations/google-apps-script-results/check.mjs` when using an env file, or `node integrations/google-apps-script-results/check.mjs` with environment values already loaded. Before approval, the check prints tab and header metadata with `headersValid: false` and exits 2. Verify column meanings, copy the exact array into Script Properties, and run the check again. Require `headersValid: true`. The check never requests student rows.
6. Confirm representative sheet cells use the intended displayed values. P accepts a blank, AB, or a plain decimal from 0 to 100. Q accepts a blank, the pending markers, or a plain decimal percentage from 0 to 100, with an optional percent sign. R accepts a blank, the pending markers, or a positive integer. Case and surrounding whitespace are ignored for markers. Invalid P is held for office review. Invalid Q or R shows **To Be Declared** for that field and leaves other valid fields available. Fix the spreadsheet cell to publish a correction within roughly 60 seconds on the next lookup. The portal never derives scholarship or rank.

## Vercel and Redis configuration

Results uses an application-generated numeric CAPTCHA. It requires no external CAPTCHA account. For a separate preview smoke test, configure the exact preview origin and an isolated Redis namespace. Use a single-region Upstash database near the Vercel function region so the rate limits and CAPTCHA verification have a shared writer. The application uses Vercel's platform-supplied `x-vercel-forwarded-for` header and requires the automatic `VERCEL` system environment variable. [Vercel request headers](https://vercel.com/docs/headers/request-headers) · [Upstash REST](https://upstash.com/docs/redis/features/restapi)

| Environment variable | Production value |
| --- | --- |
| `RESULTS_PUBLICATION` | `off` for the first deployment. |
| `RESULTS_ORIGIN` | `https://www.mahavirclasses.in` with no trailing slash. |
| `RESULTS_APPS_SCRIPT_URL` | Canonical results Apps Script `/exec` URL. |
| `RESULTS_APPS_SCRIPT_SECRET` | The first generated secret, matching `RESULTS_SERVICE_SECRET`. |
| `RESULTS_SESSION_SECRET` | The second generated secret. Keep it shared across result instances. |
| `RESULTS_REDIS_URL` | Upstash HTTPS REST endpoint with no trailing slash. |
| `RESULTS_REDIS_TOKEN` | Private read/write REST token. |
| `RESULTS_REDIS_NAMESPACE` | `production-2026` or another environment-specific namespace. |
| `RESULTS_LIMIT_SESSION_SEARCH` | Optional. Default `15` in 60 seconds. |
| `RESULTS_LIMIT_SESSION_CHALLENGE` | Optional. Default `6` generations or refreshes in 120 seconds. |
| `RESULTS_LIMIT_SESSION_VERIFY` | Optional. Default `10` in 300 seconds. |
| `RESULTS_LIMIT_SESSION_RESULT` | Optional. Default `5` in 300 seconds. |
| `RESULTS_LIMIT_IP_SEARCH` | Optional. Default `120` in 60 seconds. |
| `RESULTS_LIMIT_IP_CHALLENGE` | Optional. Default `90` generations or refreshes in 60 seconds. |
| `RESULTS_LIMIT_IP_RESULT` | Optional. Default `60` in 60 seconds. |

All Redis operations use the server's REST token. The cached six-column snapshot is encrypted with an application-held key, expires within 60 seconds and is refreshed under a distributed lease. A failed read triggers a shared cooldown, increasing from 2 seconds up to 30 seconds across repeated failures. Expired rows cannot be served as current. Use the same namespace and session secret across the deployment's instances. If rotating the session secret, also use a new namespace and expect browsers to reselect their student. Keep Vercel and CDN API caching disabled for the result routes. Downloads are generated locally and do not consume a server quota.

The Results server chooses four random digits, including possible leading zeroes, and sends a PNG and spoken English WAV. The digit samples were synthesized offline with eSpeak NG. Redis stores a keyed digest and an attempt count for two minutes. Each challenge is bound to the signed student selection and the visitor's session. Refresh replaces the previous challenge for that selection. Verification atomically consumes a correct challenge, or locks it after three incorrect entries. Audio playback uses the same challenge and attempt limit. The former `RESULTS_TURNSTILE_SITE_KEY` and `RESULTS_TURNSTILE_SECRET` settings are obsolete for Results.

CAPTCHA-only access is the office-approved policy. It provides limited resistance to automation and does not establish student identity. Search exposes up to five names, standards and seat numbers per response. A visitor who passes verification can request the selected student's result. Keep platform diagnostics free of request bodies, CAPTCHA answers, session references and student data.

## Activate or pause publication

Automatic Vercel previews are disabled for `release/genius360-results-2026`. Use a separately approved, deployment-protected preview for the smoke test below. [Vercel branch deployment controls](https://vercel.com/docs/project-configuration/git-configuration)

1. Deploy the release with `RESULTS_PUBLICATION=off` and confirm search, challenge generation and verification all return 403. Check that Hall Ticket, Answer Key and the Question Clarification form still open.
2. Before opening public access, verify the Apps Script metadata check, Vercel platform IP, Redis permissions and the approved artwork. On a deployment-protected preview with a separate Redis namespace, have the office confirm the image, audio and refresh controls and verify an approved result in a signed-out test browser. Check the PNG and the absence or pending state where an approved record is available. Remove preview result access when the test ends.
3. The scheduled publication time is **17 December 2026 at 10:00 AM IST** (`provisional@2026-12-17T10:00:00+05:30`). For immediate publication after that time, set `RESULTS_PUBLICATION=provisional` in Vercel's **Production** environment. Save all required settings, then redeploy the verified Results source to Production. Vercel applies the changes to the new deployment. Confirm its deployment ID and your production domain assignment in Deployments. [Vercel redeployment](https://vercel.com/docs/deployments/managing-deployments#redeploy-a-project)
4. Check `/#results` and a single approved real lookup from a mobile phone. Confirm the Check Result CTA, result values and save behavior. To pause disclosure, set the variable to `off` and redeploy immediately. Remove access to any older deployment URLs that still carry enabled settings, using Vercel Deployment Protection. [Vercel environment variables](https://vercel.com/docs/environment-variables) · [Deployment Protection](https://vercel.com/docs/deployment-protection)

With publication active, `GET /api/results/status` returns `{"open":true}` when the runtime settings pass validation. If it returns `{"open":false}` while search returns `503 UNAVAILABLE`, check Runtime Logs for `[results] Invalid environment variables`. The warning lists only variable names. Copy the endpoint and read/write token from Upstash's **REST** tab. `RESULTS_REDIS_URL` must be the bare HTTPS endpoint. A Redis CLI command or TCP connection string fails validation. For a live check, use the canonical `www` domain, complete the CAPTCHA with one office-approved student record, and compare the preview and saved PNG. Check the Hall Ticket and Answer Key links in the same browser.

For a credential rotation, identify other clients of the Upstash database first. Stage a fresh read/write REST credential and two independent 32-byte secrets encoded as 64 hexadecimal characters. Use a new `RESULTS_REDIS_NAMESPACE` with the new `RESULTS_SESSION_SECRET` so the deployment starts with a fresh encrypted snapshot. Coordinate changing Apps Script's `RESULTS_SERVICE_SECRET` and Vercel's matching `RESULTS_APPS_SCRIPT_SECRET` at cutover. Run the signed header check with the new secret and redeploy. Revoke the exposed Redis credential and restrict any older deployments that used the exposed session secret. If rotating the Upstash default credential by resetting the database password, do that in the cutover window since the reset briefly interrupts the database and invalidates the prior REST credentials. [Upstash REST credentials](https://upstash.com/docs/redis/features/restapi)

## Replace the artwork for final publication

Replace [public/images/result-template.png](../../public/images/result-template.png) with the approved final artwork at the same path. Keep the image at 1414 × 2000 pixels and the white panel in the same position, approximately x=26–1372 and y=744–1256. Build, verify the PNG preview and download, and deploy the updated asset through the normal release process.

The artwork identifies the result stage. The portal uses the same English and Gujarati copy and the same PNG filename pattern for both artworks. Keep the current publication setting when replacing the asset. The existing `provisional` value opens access for either artwork.

## Reproduce QA locally

Run the production build first. The integration tests use a local HTTP façade for the external endpoints and exercise the actual Lua scripts in local Valkey (Redis-compatible). Install test tools outside the tracked dependency tree.

```sh
npm install --prefix coverage/results-tools --no-audit --no-fund redis valkey-wasm
npm run build
node --test tests/hall-ticket-*.test.mjs tests/exam-lifecycle.test.mjs tests/results-mapping.test.mjs
node --test tests/results-api.test.mjs
node --test tests/results-browser.test.mjs
```

Point `RESULTS_TEST_CHROMIUM` at an installed Chrome or Chromium executable for the browser test. On Windows it defaults to the standard Chrome installation path. Set `RESULTS_QA_OUTPUT` to an empty artifact directory, or use the default `coverage/results-artifacts`. Use `RESULTS_TEST_REDIS_URL` to substitute a disposable local Redis instance for Valkey; the tests still need the Redis client in the tooling directory. Never supply a production Redis URL. The browser test blocks external traffic, exercises the real image and audio CAPTCHA with a fixed answer in the test process, and checks generated file bytes using fictional student data.
