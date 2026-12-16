import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import { NextResponse } from "next/server";
import { publication, ResultError, settings, unavailable, type Settings } from "./config";
import { verificationAction } from "./contracts";
import { normalizeSeat, parseSearch, resultFromRow, searchRows, studentFromRow, type SheetRow } from "./domain";
import { enforceLimits, redis, snapshotRows } from "./storage";

const selectionSeconds = 300;
const idPattern = /^[\w-]{32}$/;
const tokenPattern = /^[!-~]{1,2048}$/;

const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const sign = (secret: Buffer | string, value: string) =>
  createHmac("sha256", secret).update(value).digest("hex");
const privateKey = (config: Settings, kind: string, id: string) => sign(config.sessionSecret, kind + ":" + id);
const newId = () => randomBytes(24).toString("base64url");
const fingerprint = (row: SheetRow) => hash(JSON.stringify(studentFromRow(row)));

function validSignature(signature: string | undefined, expected: string) {
  return Boolean(signature && /^[a-f0-9]{64}$/.test(signature) &&
    timingSafeEqual(Buffer.from(signature, "hex"), Buffer.from(expected, "hex")));
}

export function json(data: unknown, status = 200, retry?: number) {
  const headers = new Headers({
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  });
  if (retry) headers.set("Retry-After", String(Math.max(1, retry)));
  return NextResponse.json(data, { status, headers });
}

async function body(request: Request): Promise<Record<string, unknown>> {
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json" || !request.body) {
    throw new ResultError("INVALID_INPUT", 400);
  }
  const reader = request.body.getReader();
  let received = 0;
  const chunks: Uint8Array[] = [];
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.length;
      if (received > 4096) {
        void reader.cancel().catch(() => undefined);
        throw new ResultError("INVALID_INPUT", 400);
      }
      chunks.push(value);
    }
    const value = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (value && typeof value === "object" && !Array.isArray(value)) return value;
  } catch {
    throw new ResultError("INVALID_INPUT", 400);
  } finally {
    reader.releaseLock();
  }
  throw new ResultError("INVALID_INPUT", 400);
}

function session(request: Request, config: Settings) {
  const cookieName = config.local ? "g360-result" : "__Host-g360-result";
  const cookie = request.headers.get("cookie")?.split(/;\s*/).find((part) => part.startsWith(cookieName + "="));
  const [id, signature] = (cookie?.slice(cookieName.length + 1) ?? "").split(".");
  const valid = idPattern.test(id) && validSignature(signature, privateKey(config, "session", id));
  return { cookieName, id: valid ? id : newId(), valid };
}

function ipAddress(request: Request, config: Settings): string {
  if (config.local) return "127.0.0.1";
  // Vercel supplies this header. Other hosting platforms fail closed.
  const ip = process.env.VERCEL === "1" ? request.headers.get("x-vercel-forwarded-for") ?? "" : "";
  const version = isIP(ip);
  if (version === 4) return ip;
  if (version === 6 && !ip.includes("%")) return new URL("http://[" + ip + "]").hostname.slice(1, -1);
  throw unavailable();
}

function select(config: Settings, sessionId: string, row: SheetRow) {
  const challenge = newId();
  const student = studentFromRow(row);
  const message = Buffer.from(JSON.stringify({
    seat: normalizeSeat(student.seatNumber), fingerprint: fingerprint(row), challenge,
    expires: Date.now() + selectionSeconds * 1000,
  })).toString("base64url");
  return { ...student, challenge, reference: message + "." + privateKey(config, "selection:" + sessionId, message) };
}

function selected(config: Settings, sessionId: string, reference: unknown) {
  const expired = new ResultError("SELECTION_EXPIRED", 400);
  if (typeof reference !== "string" || reference.length > 700) throw expired;
  const [message, signature, extra] = reference.split(".");
  if (extra !== undefined || !/^[\w-]+$/.test(message) ||
    !validSignature(signature, privateKey(config, "selection:" + sessionId, message))) throw expired;
  const choice = JSON.parse(Buffer.from(message, "base64url").toString("utf8")) as {
    seat: string; fingerprint: string; challenge: string; expires: number;
  };
  if (choice.expires <= Date.now()) throw expired;
  return choice;
}

async function verifyToken(config: Settings, ip: string, token: string, challenge: string) {
  // A shared one-use reservation covers concurrent redemption across Siteverify locations.
  const used = config.namespace + "turnstile:v1:" + hash(token);
  if (await redis(config, "SET", used, "1", "NX", "EX", selectionSeconds) !== "OK") {
    throw new ResultError("CAPTCHA_FAILED", 403);
  }
  let result;
  try {
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(4500),
      body: new URLSearchParams({ secret: config.turnstileSecret, response: token, remoteip: ip }),
    });
    if (!response.ok) throw unavailable();
    result = await response.json();
  } catch {
    throw unavailable();
  }
  const issued = Date.parse(result.challenge_ts);
  const now = Date.now();
  if (result.success !== true || result.hostname !== config.hostname || result.action !== verificationAction ||
      result.cdata !== challenge || !Number.isFinite(issued) || issued > now + 15_000 || issued <= now - 300_000) {
    throw new ResultError("CAPTCHA_FAILED", 403);
  }
}

async function loadSheet(config: Settings): Promise<SheetRow[]> {
  const payload = JSON.stringify({ operation: "snapshot", dataset: "genius360", timestamp: Date.now() });
  const signal = AbortSignal.timeout(6500);
  let response = await fetch(config.scriptUrl, {
    method: "POST", cache: "no-store", redirect: "manual", signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ payload, signature: sign(config.scriptSecret, payload) }),
  });
  if ([301, 302, 303].includes(response.status)) {
    const location = response.headers.get("location");
    if (!location || !/^https:\/\/script\.googleusercontent\.com\//.test(location)) throw unavailable();
    response = await fetch(location, { cache: "no-store", redirect: "error", signal });
  }
  if (!response.ok || !response.headers.get("content-type")?.startsWith("application/json")) throw unavailable();
  const result = await response.json();
  if (result?.ok !== true || !Array.isArray(result.rows) || result.rows.length > 5000 ||
      !result.rows.every((row: unknown) => Array.isArray(row) && row.length === 6 &&
        row.every((value) => typeof value === "string" && value.length <= 240))) throw unavailable();
  return result.rows;
}

export async function handleResults(request: Request, operation: "search" | "verify") {
  try {
    if (!publication().open) throw new ResultError("UNPUBLISHED", 403);
    const config = settings();
    if (request.headers.get("origin") !== config.origin) throw new ResultError("INVALID_INPUT", 400);
    const ip = ipAddress(request, config);
    const visitor = session(request, config);
    const sid = privateKey(config, "counter-session", visitor.id);
    const address = privateKey(config, "counter-ip", ip);

    if (operation === "search") {
      await enforceLimits(config, [
        ["search:s:" + sid, config.limits.sessionSearch, 60],
        ["search:i:" + address, config.limits.ipSearch, 60],
      ]);
      const query = parseSearch(await body(request));
      if (!query) throw new ResultError("INVALID_SEARCH", 400);
      const result = searchRows(await snapshotRows(config, () => loadSheet(config)), query);
      if (!result) throw new ResultError("DUPLICATE_SEAT", 409);
      const response = json({
        matches: result.rows.map((row) => select(config, visitor.id, row)), truncated: result.truncated,
      });
      if (!visitor.valid) {
        response.cookies.set(visitor.cookieName, visitor.id + "." + privateKey(config, "session", visitor.id), {
          httpOnly: true, secure: !config.local, sameSite: "strict", path: "/", maxAge: 8 * 3600,
        });
      }
      return response;
    }

    await enforceLimits(config, [
      ["verify:s:" + sid, config.limits.sessionVerify, 300],
      ["verify:i:" + address, config.limits.ipResult, 60],
    ]);
    const { reference, token } = await body(request);
    if (!visitor.valid) throw new ResultError("SELECTION_EXPIRED", 400);
    const choice = selected(config, visitor.id, reference);
    if (typeof token !== "string" || !tokenPattern.test(token)) throw new ResultError("CAPTCHA_FAILED", 403);
    await verifyToken(config, ip, token, choice.challenge);
    const match = searchRows(await snapshotRows(config, () => loadSheet(config)), { mode: "seat", query: choice.seat });
    const row = match?.rows[0];
    if (!row || fingerprint(row) !== choice.fingerprint) throw new ResultError("SELECTION_EXPIRED", 400);
    const result = resultFromRow(row);
    if (!result) throw new ResultError("INVALID_MARKS", 503);
    await enforceLimits(config, [["retrieve:s:" + sid, config.limits.sessionResult, 300]]);
    return json(result);
  } catch (cause) {
    const error = cause instanceof ResultError ? cause : unavailable();
    return json({ error: error.code }, error.status, error.retryAfter);
  }
}
