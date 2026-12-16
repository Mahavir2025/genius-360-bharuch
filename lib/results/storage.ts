import { createCipheriv, createDecipheriv, createHmac, randomBytes, randomUUID } from "node:crypto";
import { ResultError, unavailable, type Settings } from "./config";
import type { SheetRow } from "./domain";

export async function redis(config: Settings, ...command: (string | number)[]) {
  try {
    const response = await fetch(config.redisUrl, {
      method: "POST", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(3500),
      headers: { Authorization: "Bearer " + config.redisToken, "Content-Type": "application/json" },
      body: JSON.stringify(command),
    });
    if (!response.ok) throw unavailable();
    const body = await response.json();
    if (body.error || !("result" in body)) throw unavailable();
    return body.result as unknown;
  } catch {
    throw unavailable();
  }
}

// The two visitor limits are checked and charged together using the shared store's clock.
const slidingWindow = [
  "local clock = redis.call('TIME')",
  "local now = tonumber(clock[1]) * 1000 + math.floor(tonumber(clock[2]) / 1000)",
  "local retry = 0",
  "for i, key in ipairs(KEYS) do",
  "  local limit = tonumber(ARGV[i * 2])",
  "  local window = tonumber(ARGV[i * 2 + 1])",
  "  redis.call('ZREMRANGEBYSCORE', key, '-inf', now - window)",
  "  local count = redis.call('ZCARD', key)",
  "  if count >= limit then",
  "    local release = redis.call('ZRANGE', key, count - limit, count - limit, 'WITHSCORES')",
  "    retry = math.max(retry, tonumber(release[2]) + window - now)",
  "  end",
  "end",
  "if retry > 0 then return math.ceil(retry / 1000) end",
  "for i, key in ipairs(KEYS) do",
  "  redis.call('ZADD', key, now, ARGV[1])",
  "  redis.call('PEXPIRE', key, tonumber(ARGV[i * 2 + 1]))",
  "end",
  "return 0",
].join("\n");

export async function enforceLimits(config: Settings, limits: [bucket: string, count: number, seconds: number][]) {
  const retry = await redis(config, "EVAL", slidingWindow, limits.length,
    ...limits.map(([key]) => config.namespace + "limit:" + key),
    randomUUID(), ...limits.flatMap(([, count, seconds]) => [count, seconds * 1000]));
  if (typeof retry !== "number") throw unavailable();
  if (retry > 0) throw new ResultError("RATE_LIMIT", 429, retry);
}

const cacheRead = [
  "local snapshot = redis.call('GET', KEYS[1])",
  "if snapshot then return { 'ready', snapshot } end",
  "local wait = redis.call('TTL', KEYS[3])",
  "if wait >= 0 then return { 'backoff', math.max(1, wait) } end",
  "if redis.call('SET', KEYS[2], ARGV[1], 'NX', 'EX', 12) then return { 'refresh' } end",
  "return { 'wait' }",
].join("\n");

const cacheWrite = [
  "if redis.call('GET', KEYS[2]) ~= ARGV[1] then return 0 end",
  "if ARGV[2] == 'ready' then",
  "  redis.call('SET', KEYS[1], ARGV[3], 'PX', ARGV[4])",
  "  redis.call('DEL', KEYS[4])",
  "else",
  "  local failures = redis.call('INCR', KEYS[4])",
  "  redis.call('EXPIRE', KEYS[4], 180)",
  "  redis.call('SET', KEYS[3], '1', 'EX', math.min(30, 2 ^ math.min(failures, 5)))",
  "end",
  "redis.call('DEL', KEYS[2])",
  "return 1",
].join("\n");

type Snapshot = { rows: SheetRow[]; expires: number };
const pending = new Map<string, Promise<Snapshot>>();
const recent = new Map<string, Snapshot>();
const keyFor = (config: Settings) => createHmac("sha256", config.sessionSecret).update("sheet-snapshot:v1").digest();

function seal(key: Buffer, snapshot: Snapshot) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, nonce);
  const contents = Buffer.concat([cipher.update(JSON.stringify(snapshot)), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), contents]).toString("base64");
}

function open(key: Buffer, value: string): Snapshot {
  const bytes = Buffer.from(value, "base64");
  const decipher = createDecipheriv("aes-256-gcm", key, bytes.subarray(0, 12));
  decipher.setAuthTag(bytes.subarray(12, 28));
  return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString("utf8"));
}

async function refresh(config: Settings, load: () => Promise<SheetRow[]>): Promise<Snapshot> {
  const cache = config.namespace + "snapshot:v1:";
  const keys = ["data", "lock", "backoff", "failures"].map((suffix) => cache + suffix);
  const owner = randomUUID();
  const encryptionKey = keyFor(config);
  for (let attempt = 0; attempt < 7; attempt++) {
    const state = await redis(config, "EVAL", cacheRead, 3, ...keys.slice(0, 3), owner);
    if (!Array.isArray(state)) throw unavailable();
    if (state[0] === "ready" && typeof state[1] === "string") {
      try {
        const snapshot = open(encryptionKey, state[1]);
        if (snapshot.expires > Date.now() && Array.isArray(snapshot.rows)) return snapshot;
      } catch {
        // A rotated encryption key or unreadable snapshot is unavailable until it expires.
      }
      throw unavailable();
    }
    if (state[0] === "backoff") throw unavailable(Number(state[1]));
    if (state[0] === "refresh") {
      const expires = Date.now() + 60_000;
      let rows: SheetRow[];
      try {
        rows = await load();
      } catch {
        await redis(config, "EVAL", cacheWrite, 4, ...keys, owner, "failed");
        throw unavailable();
      }
      const snapshot = { rows, expires };
      const written = await redis(config, "EVAL", cacheWrite, 4, ...keys, owner, "ready",
        seal(encryptionKey, snapshot), Math.max(1, expires - Date.now()));
      if (written !== 1 || expires <= Date.now()) throw unavailable();
      return snapshot;
    }
    await new Promise((resolve) => setTimeout(resolve, Math.min(700, 100 * 2 ** attempt)));
  }
  throw unavailable(2);
}

export async function snapshotRows(config: Settings, load: () => Promise<SheetRow[]>) {
  const id = config.redisUrl + ":" + config.namespace;
  const cached = recent.get(id);
  if (cached && cached.expires > Date.now()) return cached.rows;
  const current = pending.get(id) ?? refresh(config, load)
    .then((snapshot) => { recent.set(id, snapshot); return snapshot; })
    .finally(() => pending.delete(id));
  pending.set(id, current);
  const snapshot = await current;
  if (snapshot.expires <= Date.now()) throw unavailable();
  return snapshot.rows;
}
