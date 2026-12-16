// Imported only by fixture Next.js processes. Production routes use their real endpoints.
import crypto from "node:crypto";
import { syncBuiltinESMExports } from "node:module";

const randomInt = crypto.randomInt;
crypto.randomInt = (...args) => args.length === 1 && args[0] === 10_000
  ? Number(process.env.RESULTS_FIXTURE_CAPTCHA_CODE)
  : randomInt(...args);
syncBuiltinESMExports();

const originalFetch = globalThis.fetch;
globalThis.fetch = (input, options) => {
  const url = new URL(typeof input === "object" && "url" in input ? input.url : input.toString());
  const mock = {
    "results-fixture.upstash.io": "/redis",
    "script.google.com": "/sheet",
  }[url.hostname];
  return originalFetch(mock ? process.env.RESULTS_FIXTURE_BASE + mock : input, options);
};
