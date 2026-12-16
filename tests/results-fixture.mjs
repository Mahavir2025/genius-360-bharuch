import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer as httpServer } from "node:http";
import { createServer as tcpServer } from "node:net";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";

export const localHost = "127.0.0.1";
export const fixtureOrigin = "https://results.example.test";
const scriptSecret = "1".repeat(64);

export function fixtureRows() {
  return [
    ["Arya Fixture", "7", "08EM001", "85", "", ""],
    ["Arya Fixture Rao", "6", "00008", "85", "15", ""],
    ["Meera Arya Fixture", "5", "SEAT15", "85", "15%", "2"],
    ["મીત્રા કાલ્પનિક વિદ્યાર્થી પરીક્ષણ નમૂના લાંબું સંપૂર્ણ નામ", "7", "GUJ090", "91.5", "12.5%", "3"],
    ["Zero Fixture", "7", "ZERO0", "0", "0", "1"],
    ["Pending Fixture", "5", "WAIT0", " ", "11", "2"],
    ["Absent A Fixture", "6", "ABS01", " AB ", "", ""],
    ["Absent B Fixture", "6", "ABS02", "ab", "", ""],
    ["Absent C Fixture", "6", "ABS03", "Ab", "", ""],
    ["Invalid Marks Fixture", "7", "BADP", "101", "20%", "4"],
    ["Invalid Extras Fixture", "7", "BADQR", "54", "15%%", "-2"],
    ...Array.from({ length: 304 }, (_, i) => [
      "Journey Fixture " + i, "6", "TEST" + String(i).padStart(4, "0"), "78", "10.75", "to be dec",
    ]),
    ["Duplicate A Fixture", "6", "DUPE", "34", "", ""],
    ["Duplicate B Fixture", "6", " dupe ", "38", "", ""],
  ];
}

export async function listen(server) {
  server.listen(0, localHost);
  await once(server, "listening");
  return server.address().port;
}

export async function freePort() {
  const probe = tcpServer();
  const port = await listen(probe);
  await new Promise((done) => probe.close(done));
  return port;
}

const json = (reply, status, value) => {
  reply.writeHead(status, { "Content-Type": "application/json" });
  reply.end(JSON.stringify(value));
};

export function fakeToken(challenge, mode = "valid") {
  return Buffer.from(JSON.stringify({ challenge, mode, nonce: randomUUID() })).toString("base64url");
}

export async function fixture(t) {
  const toolDir = resolve(process.env.RESULTS_TEST_TOOLS ?? "coverage/results-tools");
  const requireTools = createRequire(resolve(toolDir, "package.json"));
  const { createClient } = requireTools("redis");
  let redisUrl = process.env.RESULTS_TEST_REDIS_URL;
  let valkey;
  if (!redisUrl) {
    const { ValkeyServer } = await import(pathToFileURL(resolve(toolDir, "node_modules/valkey-wasm/dist/valkey-server.js")));
    const port = await freePort();
    valkey = await new ValkeyServer({ port }).start();
    redisUrl = "redis://" + localHost + ":" + port;
  }
  const client = createClient({ url: redisUrl });
  await client.connect();
  const state = { rows: fixtureRows(), sheetReads: 0, captchaCalls: 0, sheetStatus: 200, sheetDelay: 100, redisDown: false };
  // Each fixture uses its own prefix, even when a developer supplies a test Redis URL.
  const namespace = randomUUID();
  const web = httpServer(async (request, reply) => {
    try {
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      const raw = Buffer.concat(chunks).toString("utf8");
      if (request.url === "/redis") {
        if (state.redisDown) return json(reply, 503, { error: "fixture unavailable" });
        const result = await client.sendCommand(JSON.parse(raw).map(String));
        return json(reply, 200, { result });
      }
      if (request.url === "/sheet") {
        const { payload, signature } = JSON.parse(raw);
        assert.equal(signature, createHmac("sha256", scriptSecret).update(payload).digest("hex"));
        const operation = JSON.parse(payload);
        assert.equal(operation.operation, "snapshot");
        assert.equal(operation.dataset, "genius360");
        state.sheetReads++;
        await delay(state.sheetDelay);
        return json(reply, state.sheetStatus, { ok: state.sheetStatus === 200, rows: state.rows });
      }
      if (request.url === "/captcha") {
        state.captchaCalls++;
        const { challenge, mode } = JSON.parse(Buffer.from(new URLSearchParams(raw).get("response"), "base64url"));
        if (mode === "upstream") return json(reply, 503, {});
        return json(reply, 200, {
          success: mode !== "invalid",
          action: mode === "action" ? "wrong_action" : "genius360_result",
          cdata: mode === "binding" ? "wrong_binding" : challenge,
          hostname: mode === "hostname" ? "other.example.test" : request.headers["x-fixture-hostname"] ?? state.hostname,
          challenge_ts: new Date(Date.now() - (mode === "expired" ? 310000 : 10)).toISOString(),
        });
      }
      json(reply, 404, {});
    } catch (error) {
      console.error("Fixture error:", error.message);
      json(reply, 500, {});
    }
  });
  const webPort = await listen(web);
  t.after(async () => {
    await new Promise((done) => { web.close(done); web.closeAllConnections(); });
    client.destroy();
    await valkey?.stop();
  });

  async function start({ browser = false, publication = "provisional", ...limits } = {}) {
    const port = await freePort();
    const base = "http://" + localHost + ":" + port;
    const origin = browser ? base : fixtureOrigin;
    state.hostname = new URL(origin).hostname;
    const child = spawn(process.execPath, [
      "--import", new URL("results-upstreams.mjs", import.meta.url).href,
      "node_modules/next/dist/bin/next", "start", "--hostname", localHost, "--port", String(port),
    ], {
      windowsHide: true,
      env: {
        ...process.env, ...limits, VERCEL: browser ? "" : "1", HALL_TICKET_MODE: "mock",
        RESULTS_FIXTURE_BASE: "http://" + localHost + ":" + webPort,
        RESULTS_ORIGIN: origin, RESULTS_PUBLICATION: publication, RESULTS_TURNSTILE_SITE_KEY: "fixture-site",
        RESULTS_SESSION_SECRET: "2".repeat(64), RESULTS_APPS_SCRIPT_URL: "https://script.google.com/macros/s/FIXTURE/exec",
        RESULTS_APPS_SCRIPT_SECRET: scriptSecret, RESULTS_TURNSTILE_SECRET: "fixture-secret",
        RESULTS_REDIS_URL: "https://results-fixture.upstash.io", RESULTS_REDIS_TOKEN: "fixture-redis-token",
        RESULTS_REDIS_NAMESPACE: namespace,
      },
    });
    let output = "";
    child.stdout.on("data", (value) => { output += value; });
    child.stderr.on("data", (value) => { output += value; });
    t.after(async () => {
      if (child.exitCode !== null) return;
      const exited = once(child, "exit");
      child.kill();
      await exited;
    });
    for (let tries = 0; tries < 120; tries++) {
      if (child.exitCode !== null) break;
      try {
        const response = await fetch(base + "/api/results/status");
        await response.body.cancel();
        return {
          base, origin,
          async request(path, data, { ip = "192.0.2.1", cookie, headers } = {}) {
            const response = await fetch(base + "/api/results/" + path, data ? {
              method: "POST",
              headers: {
                "Content-Type": "application/json", origin, "x-vercel-forwarded-for": ip,
                ...(cookie ? { cookie } : {}), ...headers,
              },
              body: JSON.stringify(data),
            } : undefined);
            assert.equal(response.headers.get("cache-control"), "private, no-store");
            return {
              status: response.status, body: await response.json(),
              cookie: response.headers.get("set-cookie")?.split(";")[0],
              retry: Number(response.headers.get("retry-after")),
            };
          },
        };
      } catch {
        await delay(75);
      }
    }
    throw Error("Fixture Next.js did not start. Run npm run build first.\n" + output);
  }

  return { state, client, namespace, start };
}
