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

## Vercel and Turnstile configuration

Create a managed Turnstile widget for the exact production hostname. The server checks `hostname`, `action=genius360_result`, the selected student's `cData` value, issue time, and one-time use. Add the widget's public site key and private secret to Vercel. For a separate preview smoke test, use its exact hostname, widget and environment, and isolated Redis namespace. Use a single-region Upstash Redis database near the Vercel function region so limit scripts and replay protection use one shared writer. The application uses Vercel's platform-supplied `x-vercel-forwarded-for` header and requires the automatic `VERCEL` system environment variable. [Turnstile Siteverify](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/) · [Vercel request headers](https://vercel.com/docs/headers/request-headers) · [Upstash REST](https://upstash.com/docs/redis/features/restapi)

| Environment variable | Production value |
| --- | --- |
| `RESULTS_PUBLICATION` | `off` for the first deployment. |
| `RESULTS_ORIGIN` | `https://www.mahavirclasses.in` with no trailing slash. |
| `RESULTS_APPS_SCRIPT_URL` | Canonical results Apps Script `/exec` URL. |
| `RESULTS_APPS_SCRIPT_SECRET` | The first generated secret, matching `RESULTS_SERVICE_SECRET`. |
| `RESULTS_SESSION_SECRET` | The second generated secret. Keep it shared across result instances. |
| `RESULTS_TURNSTILE_SITE_KEY` | Public production widget key. |
| `RESULTS_TURNSTILE_SECRET` | Private production widget secret. |
| `RESULTS_REDIS_URL` | Upstash HTTPS REST endpoint with no trailing slash. |
| `RESULTS_REDIS_TOKEN` | Private read/write REST token. |
| `RESULTS_REDIS_NAMESPACE` | `production-2026` or another environment-specific namespace. |
| `RESULTS_LIMIT_SESSION_SEARCH` | Optional. Default `15` in 60 seconds. |
| `RESULTS_LIMIT_SESSION_VERIFY` | Optional. Default `10` in 300 seconds. |
| `RESULTS_LIMIT_SESSION_RESULT` | Optional. Default `5` in 300 seconds. |
| `RESULTS_LIMIT_IP_SEARCH` | Optional. Default `120` in 60 seconds. |
| `RESULTS_LIMIT_IP_RESULT` | Optional. Default `60` in 60 seconds. |

All Redis operations use the server's REST token. The cached six-column snapshot is encrypted with an application-held key, expires within 60 seconds and is refreshed under a distributed lease. A failed read triggers a shared cooldown, increasing from 2 seconds up to 30 seconds across repeated failures. Expired rows cannot be served as current. Use the same namespace and session secret across the deployment's instances. If rotating the session secret, also use a new namespace and expect browsers to reselect their student. Keep Vercel and CDN API caching disabled for the result routes. Downloads are generated locally and do not consume a server quota.

CAPTCHA-only access is the office-approved policy. It provides abuse protection and does not establish student identity. Search exposes up to five names, standards and seat numbers per response. A visitor who passes verification can request the selected student's result. Keep platform diagnostics free of request bodies, CAPTCHA tokens, session references and student data.

## Activate or pause publication

1. Deploy the release with `RESULTS_PUBLICATION=off` and confirm search and verification both return 403. Check that Hall Ticket, Answer Key and the Question Clarification form still open.
2. Before opening public access, verify the Apps Script metadata check, production widget hostname, Vercel platform IP, Redis permissions, and the approved artwork. On a deployment-protected preview using the same adapter, have the office confirm an approved result in a signed-out test browser, including the PNG and the absence or pending state where an approved record is available. Use a separate preview namespace. Remove preview result access when the test ends.
3. For immediate publication on **16 December 2026 IST**, set the production variable to `provisional` and redeploy the same verified release after the normal manual merge. To schedule publication, use the timestamp form, for example `provisional@2026-12-16T18:30:00+05:30`, and deploy before that time. Use a timezone offset or `Z`. Vercel environment changes apply to new deployments. Publication uses server time, independent of the earlier 17 December announcement.
4. Check `/#results` and a single approved real lookup from a mobile phone. Confirm the Check Result CTA, result values and save behavior. To pause disclosure, set the variable to `off` and redeploy immediately. Remove access to any older deployment URLs that still carry enabled settings, using Vercel Deployment Protection. [Vercel environment variables](https://vercel.com/docs/environment-variables) · [Deployment Protection](https://vercel.com/docs/deployment-protection)

## Replace the artwork for final publication

The original official asset is [public/images/result-template.png](../../public/images/result-template.png), 1414 × 2000 pixels. Its white panel spans approximately x=26–1372 and y=744–1256. The renderer clips its overlay to the inset rectangle in [lib/results/artwork.ts](../../lib/results/artwork.ts) and draws the rest at native resolution. For final publication, replace the file with the approved matching-size artwork and confirm its white panel accepts the same inset rectangle. Change the English and Gujarati titles and announcement copy in the artwork configuration to the office-approved final wording. Build, test the PNG against the new template, and release through the normal merge. Column entries alone cannot change the artwork or the publication wording.

## Reproduce QA locally

Run the production build first. The integration tests use a local HTTP façade for the external endpoints and exercise the actual Lua scripts in local Valkey (Redis-compatible). Install test tools outside the tracked dependency tree.

```sh
npm install --prefix coverage/results-tools --no-audit --no-fund redis valkey-wasm
npm run build
node --test tests/hall-ticket-*.test.mjs tests/exam-lifecycle.test.mjs tests/results-mapping.test.mjs
node --test tests/results-api.test.mjs
node --test tests/results-browser.test.mjs
```

Point `RESULTS_TEST_CHROMIUM` at an installed Chrome or Chromium executable for the browser test. On Windows it defaults to the standard Chrome installation path. Set `RESULTS_QA_OUTPUT` to an empty artifact directory, or use the default `coverage/results-artifacts`. Use `RESULTS_TEST_REDIS_URL` to substitute a disposable local Redis instance for Valkey; the tests still need the Redis client in the tooling directory. Never supply a production Redis URL. The browser test blocks external browser traffic, renders a fictional CAPTCHA fixture, and tests generated file bytes rather than taking screenshots of sensitive data.
