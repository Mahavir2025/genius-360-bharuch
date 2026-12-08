import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { fixtureEnv } from "./hall-ticket-fixtures.mjs";

async function start(t, settings) {
  const probe = createServer();
  probe.listen(0, "127.0.0.1");
  await once(probe, "listening");
  const { port } = probe.address();
  await new Promise((resolve) => probe.close(resolve));

  const child = spawn(process.execPath, [
    "--import", new URL("hall-ticket-upstreams.mjs", import.meta.url).href,
    "node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(port),
  ], { env: { ...process.env, ...fixtureEnv, ...settings }, windowsHide: true });
  let output = "";
  child.stdout.on("data", (chunk) => { output += chunk; });
  child.stderr.on("data", (chunk) => { output += chunk; });
  t.after(async () => {
    if (child.exitCode === null) {
      const exited = once(child, "exit");
      child.kill();
      await exited;
    }
  });

  const base = `http://127.0.0.1:${port}/api/hall-ticket/`;
  for (let attempt = 0; attempt < 100; attempt++) {
    if (child.exitCode !== null) break;
    try {
      const response = await fetch(`${base}options`);
      await response.body.cancel();
      return async (path, payload, headers = {}) => {
        const response = await fetch(`${base}${path}`, payload ? {
          method: "POST",
          headers: { "Content-Type": "application/json", Origin: new URL(base).origin, ...headers },
          body: JSON.stringify(payload),
        } : { headers });
        const isJson = response.headers.get("content-type")?.startsWith("application/json");
        if (isJson) assert.equal(response.headers.get("cache-control"), "private, no-store");
        let json = null;
        if (isJson) json = await response.json();
        else await response.body?.cancel();
        return { status: response.status, json, headers: response.headers };
      };
    } catch {
      await delay(100);
    }
  }
  throw new Error(`Next.js test server did not start. Run the production build before this suite.\n${output}`);
}

const query = (name) => ({ mode: "name", name });

test("API mode searches and resolves released tickets immediately while validating requests", async (t) => {
  const request = await start(t, {});
  const info = await request("options");
  assert.deepEqual(info.json, { mode: "api" });
  assert.equal(info.headers.get("set-cookie"), null);
  assert.equal((await request("verify", {})).status, 404);
  assert.equal((await request("search", query("Mira"), { Origin: "https://example.invalid" })).status, 400);

  const options = await request("options?filters=1&standard=5&medium=English");
  assert.deepEqual(options.json.options.centres, ["Teaching Centre A"]);
  const matches = (await request("search", query("Mira Fixture"))).json.matches;
  assert.deepEqual(matches.map(({ studentRef }) => studentRef), ["00051", "00052"]);
  assert.equal(matches[0].pdfUrl, undefined);
  assert.equal(matches[0].mobile, undefined);
  assert.equal((await request("search", query("No such person"))).json.matches.length, 0);
  assert.equal((await request("search", query("x"))).status, 400);
  assert.equal((await request("search", { mode: "filters", filters: { standard: "5", centre: "Teaching Centre A" } })).status, 400);
  assert.equal((await request("ticket", { studentRef: "00060" })).status, 404);
  assert.equal((await request("ticket", { studentRef: "fixture-file-00051" })).status, 404);
  const first = (await request("ticket", { studentRef: matches[0].studentRef })).json;
  const second = (await request("ticket", { studentRef: matches[1].studentRef })).json;
  assert.equal(first.details.examCentre, "Exam Venue East");
  assert.equal(first.pdf.preview, "https://drive.google.com/file/d/fixture-file-00051/preview?resourcekey=0-example");
  assert.match(first.pdf.download, /id=fixture-file-00051/);
  assert.match(second.pdf.open, /fixture-file-00052\/view$/);

  for (const name of ["Network Failure", "Invalid Response", "Bad Redirect", "Login Page"]) {
    const failure = await request("search", query(name));
    assert.equal(failure.status, 503);
    assert.equal(failure.json.error.code, "UNAVAILABLE");
  }
  assert.equal((await request("search", query("Upstream Timeout"))).status, 504);
});

test("concurrent ticket requests share ten slots and publish Retry-After", async (t) => {
  const request = await start(t, {});
  const responses = await Promise.all(Array.from({ length: 15 }, () => request("ticket", { studentRef: "00051" })));
  assert.equal(responses.filter(({ status }) => status === 200).length, 10);
  const rejected = responses.filter(({ status }) => status === 429);
  assert.equal(rejected.length, 5);
  for (const { json, headers } of rejected) {
    assert.equal(json.error.code, "TOO_MANY_REQUESTS");
    assert.equal(headers.get("retry-after"), String(json.error.retryAfterSeconds));
    assert.ok(json.error.retryAfterSeconds >= 1 && json.error.retryAfterSeconds <= 300);
  }
  assert.equal((await request("search", query("Mira"))).status, 200);
  assert.equal((await request("options?filters=1")).status, 200);
});

test("serves valid tickets and filters when the optional columns contain no values", async (t) => {
  const request = await start(t, { HALL_TICKET_FIXTURE_BLANK_OPTIONAL: "1" });
  const options = await request("options?filters=1&standard=5&medium=English");
  assert.deepEqual(options.json.options.centres, []);

  const filters = { standard: "5", medium: "English" };
  const search = await request("search", { mode: "filters", filters });
  assert.deepEqual(search.json.matches.map(({ studentRef }) => studentRef), ["00051", "00052"]);
  assert.ok(search.json.matches.every(({ centre }) => centre === ""));

  const ticket = await request("ticket", { studentRef: "00051" });
  assert.equal(ticket.status, 200);
  assert.equal(ticket.json.details.centre, "");
  assert.equal(ticket.json.details.examRoom, "");
  assert.equal(ticket.json.details.examCentre, "Exam Venue East");
  assert.match(ticket.json.pdf.download, /id=fixture-file-00051/);
});

test("mock mode returns fictional results without upstream credentials", async (t) => {
  const request = await start(t, { HALL_TICKET_MODE: "mock", HALL_TICKET_APPS_SCRIPT_SECRET: "" });
  const matches = (await request("search", query("Mira"))).json.matches;
  assert.equal(matches.length, 2);
  assert.equal((await request("ticket", { studentRef: matches[0].studentRef })).json.pdf, null);
  assert.equal((await request("ticket", { studentRef: "00051" })).status, 404);
});

test("missing production configuration fails closed", async (t) => {
  const request = await start(t, { HALL_TICKET_APPS_SCRIPT_SECRET: "" });
  assert.equal((await request("options")).status, 503);
  assert.equal((await request("ticket", { studentRef: "00051" })).status, 503);
});

test("production runtime rejects the legacy reference dataset", async (t) => {
  const request = await start(t, { HALL_TICKET_DATASET: "reference" });
  assert.equal((await request("options")).status, 503);
});
