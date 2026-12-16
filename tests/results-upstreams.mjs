// Imported only by fixture Next.js processes. Production routes use their real endpoints.
const originalFetch = globalThis.fetch;
globalThis.fetch = (input, options) => {
  const url = new URL(typeof input === "object" && "url" in input ? input.url : input.toString());
  const mock = {
    "results-fixture.upstash.io": "/redis",
    "script.google.com": "/sheet",
    "challenges.cloudflare.com": "/captcha",
  }[url.hostname];
  return originalFetch(mock ? process.env.RESULTS_FIXTURE_BASE + mock : input, options);
};
