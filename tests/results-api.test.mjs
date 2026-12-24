import assert from "node:assert/strict";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { fixture, fixtureCode } from "./results-fixture.mjs";

const byName = (query) => ({ mode: "name", query });
const bySeat = (query) => ({ mode: "seat", query });
const select = async (app, query, options) => {
  const search = await app.request("search", bySeat(query), options);
  assert.equal(search.status, 200, JSON.stringify(search.body));
  assert.equal(search.body.matches.length, 1);
  return { student: search.body.matches[0], cookie: options?.cookie ?? search.cookie };
};
const issue = (app, { student, cookie }, options = {}) =>
  app.request("challenge", { reference: student.reference }, { cookie, ...options });
const redeem = (app, { student, cookie }, challengeId, code = fixtureCode, options = {}) =>
  app.request("verify", { reference: student.reference, challengeId, code }, { cookie, ...options });
const verify = async (app, picked, options = {}) => {
  const challenge = await issue(app, picked, options);
  assert.equal(challenge.status, 200, JSON.stringify(challenge.body));
  return redeem(app, picked, challenge.body.id, fixtureCode, options);
};

test("server publication gate treats off and future as closed, independently of browser time", async (t) => {
  const { state, start } = await fixture(t);
  for (const publication of ["off", "provisional@2099-12-16T10:00:00+05:30", "provisional@broken"]) {
    const app = await start({ publication });
    assert.equal((await app.request("status")).body.open, false);
    assert.equal((await app.request("search", bySeat("08EM001"), { headers: { Date: "Tue, 30 Dec 2099 00:00:00 GMT" } })).status, 403);
    assert.equal((await app.request("challenge", { reference: "fake" })).status, 403);
    assert.equal((await app.request("verify", { challengeId: "fake", reference: "fake", code: "0000" })).status, 403);
  }
  assert.equal(state.sheetReads, 0);
  const active = await start({ publication: "provisional@2026-12-15T10:00:00+05:30" });
  assert.equal((await active.request("status")).body.open, true);
});

test("open publication with invalid settings fails closed and logs only variable names", async (t) => {
  const { state, start } = await fixture(t);
  const invalid = {
    RESULTS_ORIGIN: "",
    RESULTS_SESSION_SECRET: "fixture-session-secret",
    RESULTS_APPS_SCRIPT_SECRET: "fixture-script-secret",
    RESULTS_APPS_SCRIPT_URL: "https://fixture.invalid",
    RESULTS_REDIS_URL: "redis-cli --tls -u redis://default:fixture-password@fixture.upstash.io:6379",
    RESULTS_REDIS_TOKEN: "",
    RESULTS_REDIS_NAMESPACE: "fixture namespace",
    RESULTS_LIMIT_SESSION_SEARCH: "0",
    RESULTS_LIMIT_SESSION_CHALLENGE: "-1",
    RESULTS_LIMIT_SESSION_VERIFY: "10000",
    RESULTS_LIMIT_SESSION_RESULT: "1.5",
    RESULTS_LIMIT_IP_SEARCH: "",
    RESULTS_LIMIT_IP_CHALLENGE: " 2",
    RESULTS_LIMIT_IP_RESULT: "no-limit",
  };
  const app = await start(invalid);
  assert.deepEqual((await app.request("status")).body, { open: false });
  const search = await app.request("search", bySeat("08EM001"));
  assert.equal(search.status, 503);
  assert.deepEqual(search.body, { error: "UNAVAILABLE" });
  assert.deepEqual(app.output.split(/\r?\n/).filter((line) => line.includes("RESULTS_")), [
    Object.keys(invalid).join(", "),
  ]);
  for (const value of ["fixture-session-secret", "fixture-script-secret", "fixture-password"]) {
    assert.equal(app.output.includes(value), false);
  }
  assert.equal(state.sheetReads, 0);
});

test("search and result API validate formats, student binding, replay and session limits", async (t) => {
  const { state, start } = await fixture(t);
  const [app, twin] = await Promise.all([start(), start()]);
  const exact = await app.request("search", byName("  ARYA   fixture   "));
  assert.deepEqual(exact.body.matches.map(({ seatNumber }) => seatNumber), ["08EM001", "00008", "SEAT15"]);
  assert.deepEqual(Object.keys(exact.body.matches[0]).sort(), ["name", "reference", "seatNumber", "standard"]);
  assert.equal((await app.request("search", byName("arya fix"))).body.matches.length, 3);
  assert.equal((await app.request("search", byName("મીત્રા"))).body.matches[0].seatNumber, "GUJ090");
  const many = await app.request("search", byName("Journey"));
  assert.equal(many.body.matches.length, 5);
  assert.equal(many.body.truncated, true);
  assert.equal((await app.request("search", byName(" a ! "))).status, 400);
  assert.equal((await app.request("search", bySeat("dupe"))).status, 409);
  assert.deepEqual((await app.request("search", bySeat("8"))).body.matches, []);
  assert.equal((await app.request("search", bySeat("08em001"), { headers: { origin: "https://bad.invalid" } })).status, 400);

  const first = await select(app, " 08em001 ");
  assert.deepEqual((await verify(twin, first)).body, {
    name: "Arya Fixture", standard: "7", seatNumber: "08EM001", status: "declared", marks: 85, maximum: 100,
    scholarship: null, rank: null,
  });

  for (const [seat, expected] of [
    ["00008", { marks: 85, scholarship: "15", rank: null }],
    ["SEAT15", { marks: 85, scholarship: "15%", rank: 2 }],
    ["GUJ090", { marks: 91.5, scholarship: "12.5%", rank: 3 }],
    ["ZERO0", { marks: 0, scholarship: "0", rank: 1 }],
    ["WAIT0", { status: "pending" }], ["ABS01", { status: "absent" }],
    ["ABS02", { status: "absent" }], ["ABS03", { status: "absent" }],
    ["BADQR", { marks: 54, scholarship: "12,50\u00a0%", rank: null }],
  ]) {
    const response = await verify(twin, await select(app, seat));
    assert.equal(response.status, 200, seat);
    for (const [key, value] of Object.entries(expected)) assert.equal(response.body[key], value, seat);
    if (expected.status) assert.equal(Object.hasOwn(response.body, "marks"), false);
  }
  assert.equal((await verify(twin, await select(app, "BADP"))).body.error, "INVALID_MARKS");
  assert.equal(state.sheetReads, 1);

  const repeat = await select(app, "08EM001", { ip: "192.0.2.2" });
  const outcomes = [];
  for (let index = 0; index < 6; index++) {
    outcomes.push(await verify(index % 2 ? app : twin, repeat, { ip: "192.0.2.2" }));
  }
  assert.equal(outcomes.filter(({ status }) => status === 200).length, 5);
  assert.ok(outcomes.find(({ status, retry }) => status === 429 && retry > 0));
  const attempts = await select(app, "00008", { ip: "192.0.2.3" });
  const attemptChallenge = await issue(twin, attempts, { ip: "192.0.2.3" });
  assert.equal(attemptChallenge.status, 200);
  const rejected = await Promise.all(Array.from({ length: 11 }, () =>
    redeem(twin, attempts, attemptChallenge.body.id, "1234", { ip: "192.0.2.3" })));
  assert.equal(rejected.filter(({ status }) => status === 403).length, 10);
  assert.equal(rejected.filter(({ status }) => status === 429).length, 1);
  const browser = { cookie: first.cookie, ip: "192.0.2.4" };
  for (let i = 0; i < 14; i++) assert.equal((await twin.request("search", bySeat("08EM001"), browser)).status, 200);
  assert.equal((await app.request("search", bySeat("08EM001"), browser)).status, 429);
});

test("numeric CAPTCHA binds media to the session and selection, expires and consumes atomically", async (t) => {
  const { state, start, client, namespace } = await fixture(t);
  const [app, twin] = await Promise.all([start(), start()]);
  const first = await select(app, "08EM001");
  const other = await select(app, "00008", { cookie: first.cookie });
  const stranger = await select(app, "08EM001");
  const initial = await issue(app, first);
  assert.equal(initial.status, 200);
  assert.deepEqual(Object.keys(initial.body).sort(), ["audio", "id", "image"]);
  assert.ok(initial.body.image.startsWith("data:image/png;base64,iVBORw0KGgo"));
  assert.equal(Buffer.from(initial.body.audio.split(",")[1], "base64").subarray(0, 12).toString("ascii", 8), "WAVE");
  assert.equal(state.sheetReads, 1);

  const keyPattern = "g360:results:" + namespace + ":captcha:v1:*";
  const [cacheKey] = await client.keys(keyPattern);
  const initialTtl = await client.pTTL(cacheKey);
  assert.ok(initialTtl > 115_000 && initialTtl <= 120_000);
  const record = JSON.parse(await client.get(cacheKey));
  assert.deepEqual(Object.keys(record).sort(), ["attempts", "digest", "id"]);
  assert.match(record.digest, /^[a-f0-9]{64}$/);
  assert.equal(record.attempts, 0);

  assert.equal((await issue(twin, { ...first, cookie: stranger.cookie })).body.error, "SELECTION_EXPIRED");
  assert.equal((await redeem(twin, { ...first, cookie: stranger.cookie }, initial.body.id)).body.error, "SELECTION_EXPIRED");
  assert.equal((await redeem(twin, other, initial.body.id)).body.error, "CAPTCHA_EXPIRED");
  assert.equal((await redeem(twin, first, initial.body.id, "427")).body.error, "CAPTCHA_INPUT");
  const wrong = await redeem(twin, first, initial.body.id, "1234");
  assert.deepEqual(wrong.body, { error: "CAPTCHA_INCORRECT", attemptsLeft: 2 });
  assert.ok(await client.pTTL(cacheKey) <= initialTtl);

  const refreshed = await issue(twin, first);
  assert.equal(refreshed.status, 200);
  assert.notEqual(refreshed.body.id, initial.body.id);
  assert.equal((await redeem(app, first, initial.body.id)).body.error, "CAPTCHA_EXPIRED");
  const race = await Promise.all([app, twin].map((instance) => redeem(instance, first, refreshed.body.id)));
  assert.deepEqual(race.map(({ status }) => status).sort(), [200, 403]);
  assert.equal(race.find(({ status }) => status === 403).body.error, "CAPTCHA_EXPIRED");
  assert.equal(await client.exists(cacheKey), 0);

  const locking = await select(app, "00008");
  const lockChallenge = await issue(twin, locking);
  assert.equal(lockChallenge.status, 200);
  const failures = await Promise.all([app, twin, app, twin].map((instance) =>
    redeem(instance, locking, lockChallenge.body.id, "1234")));
  assert.ok(failures.every(({ status }) => status === 403));
  assert.deepEqual(failures.map(({ body }) => body.attemptsLeft ?? body.error).sort(), [1, 2, "CAPTCHA_LOCKED", "CAPTCHA_LOCKED"]);
  assert.equal((await redeem(twin, locking, lockChallenge.body.id)).body.error, "CAPTCHA_LOCKED");

  const expiring = await select(app, "08EM001");
  const expiringChallenge = await issue(app, expiring);
  assert.equal(expiringChallenge.status, 200);
  for (const entry of await client.keys(keyPattern)) {
    if (JSON.parse(await client.get(entry)).id === expiringChallenge.body.id) await client.pExpire(entry, 20);
  }
  await delay(60);
  assert.equal((await redeem(twin, expiring, expiringChallenge.body.id)).body.error, "CAPTCHA_EXPIRED");
});

test("generation and refresh share session and IP limits across instances", async (t) => {
  const { start } = await fixture(t);
  const overrides = { RESULTS_LIMIT_SESSION_CHALLENGE: "2", RESULTS_LIMIT_IP_CHALLENGE: "4" };
  const [app, twin] = await Promise.all([start(overrides), start(overrides)]);
  const picked = await select(app, "08EM001");
  assert.equal((await issue(app, picked)).status, 200);
  assert.equal((await issue(twin, picked)).status, 200);
  const sessionLimit = await issue(app, picked);
  assert.equal(sessionLimit.status, 429);
  assert.ok(sessionLimit.retry >= 1 && sessionLimit.retry <= 120);
  for (let i = 0; i < 2; i++) assert.equal((await issue(twin, await select(app, "08EM001"))).status, 200);
  const ipLimit = await issue(twin, await select(app, "08EM001"));
  assert.equal(ipLimit.status, 429);
  assert.ok(ipLimit.retry >= 1 && ipLimit.retry <= 60);
});

test("315 synthetic journeys across two Next.js processes plus a shared Wi-Fi burst", async (t) => {
  const { state, start } = await fixture(t);
  const apps = await Promise.all([start(), start()]);
  const durations = [];
  const results = [];
  const began = performance.now();
  for (let offset = 0; offset < 315; offset += 45) {
    await Promise.all(state.rows.slice(offset, Math.min(315, offset + 45)).map(async (row, index) => {
      const start = performance.now();
      const options = { ip: "198.51.100." + (1 + Math.floor((offset + index) / 15)) };
      const picked = await select(apps[index % 2], row[2], options);
      const result = await verify(apps[(index + 1) % 2], picked, options);
      assert.equal(result.status, row[2] === "BADP" ? 503 : 200, row[2]);
      durations.push(performance.now() - start);
      results.push(result.status);
    }));
  }
  const elapsed = performance.now() - began;
  durations.sort((a, b) => a - b);
  assert.equal(results.length, 315);
  assert.equal(state.sheetReads, 1);

  const ip = "203.0.113.99";
  const search = await Promise.all(Array.from({ length: 126 }, (_, index) =>
    apps[index % 2].request("search", bySeat("08EM001"), { ip, headers: { "x-forwarded-for": "192.0.2." + (index + 1) } })));
  assert.equal(search.filter(({ status }) => status === 200).length, 120);
  assert.equal(search.filter(({ status }) => status === 429).length, 6);
  const burst = await Promise.all(search.filter(({ status }) => status === 200).slice(0, 72).map((response, index) =>
    verify(apps[index % 2], { student: response.body.matches[0], cookie: response.cookie }, { ip })));
  assert.equal(burst.filter(({ status }) => status === 200).length, 60);
  assert.equal(burst.filter(({ status, retry }) => status === 429 && retry > 0).length, 12);
  t.diagnostic(JSON.stringify({
    journeys: 315, successful: 314, deliberatelyInvalidMarks: 1, totalMs: Math.round(elapsed),
    journeyP50Ms: Math.round(durations[157]), journeyP95Ms: Math.round(durations[299]),
    journeyMaxMs: Math.round(durations.at(-1)), sheetReads: state.sheetReads,
    sharedIpSearch: "120 allowed, 6 HTTP 429", sharedIpVerify: "60 allowed, 12 HTTP 429",
  }));
});

test("shared cache refreshes edits within 60 seconds and backs off on Sheets 429 and 503", { timeout: 95_000 }, async (t) => {
  const { state, start, client, namespace } = await fixture(t);
  const apps = await Promise.all([start(), start()]);
  const selected = await select(apps[0], "08EM001");
  assert.equal((await verify(apps[1], selected)).body.marks, 85);
  state.rows[0].splice(3, 3, "88", "17.50%", "4");
  assert.equal((await verify(apps[1], selected)).body.scholarship, null);
  const key = "g360:results:" + namespace + ":snapshot:v1:data";
  const ttl = await client.pTTL(key);
  assert.ok(ttl > 0 && ttl <= 60_000);
  const sealed = await client.get(key);
  assert.ok(sealed && !sealed.includes("Arya Fixture"));
  await delay(ttl + 50);
  const corrected = await verify(apps[0], await select(apps[1], "08EM001"));
  assert.equal(corrected.body.marks, 88);
  assert.equal(corrected.body.scholarship, "17.50%");
  assert.equal(corrected.body.rank, 4);
  assert.equal(state.sheetReads, 2);

  const separate = await fixture(t);
  const [app, twin] = await Promise.all([separate.start(), separate.start()]);
  separate.state.sheetStatus = 429;
  const failures = await Promise.all(Array.from({ length: 24 }, (_, index) =>
    (index % 2 ? app : twin).request("search", bySeat("08EM001"))));
  assert.ok(failures.every(({ status, retry }) => status === 503 && retry > 0));
  assert.equal(separate.state.sheetReads, 1);
  await delay(2250);
  separate.state.sheetStatus = 503;
  assert.equal((await app.request("search", bySeat("08EM001"))).status, 503);
  assert.equal(separate.state.sheetReads, 2);
  const backoff = await twin.request("search", bySeat("08EM001"));
  assert.equal(backoff.status, 503);
  assert.ok(backoff.retry > 0 && backoff.retry <= 4);
  assert.equal(separate.state.sheetReads, 2);
  await delay(4250);
  separate.state.sheetStatus = 200;
  assert.equal((await twin.request("search", bySeat("08EM001"))).status, 200);
  separate.state.redisDown = true;
  assert.equal((await twin.request("search", bySeat("08EM001"))).status, 503);
  assert.equal(separate.state.sheetReads, 3);
});
