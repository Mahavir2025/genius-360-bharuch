import type { Publication } from "./contracts";

export function publication(now = Date.now()): Publication {
  const setting = process.env.RESULTS_PUBLICATION ?? "off";
  if (setting === "provisional") return { open: true };
  const scheduled = /^provisional@(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:Z|[+-]\d\d:\d\d))$/.exec(setting);
  if (!scheduled) return { open: false };
  const startsAt = Date.parse(scheduled[1]);
  if (!Number.isFinite(startsAt)) return { open: false };
  if (startsAt <= now) return { open: true };
  return { open: false, refreshIn: Math.max(1, Math.ceil((startsAt - now) / 1000)) };
}

export class ResultError extends Error {
  constructor(readonly code: string, readonly status: number, readonly retryAfter?: number) {
    super(code);
  }
}

export const unavailable = (retryAfter = 5) => new ResultError("UNAVAILABLE", 503, retryAfter);

let reportedInvalidSettings: string | undefined;

export function settings() {
  const env = process.env;
  const origin = env.RESULTS_ORIGIN ?? "";
  const local = !env.VERCEL && /^http:\/\/127\.0\.0\.1:\d+$/.test(origin);
  const invalid: string[] = [];
  function validate(name: string, valid: boolean) {
    if (!valid) invalid.push(name);
  }

  validate("RESULTS_ORIGIN", local || /^https:\/\/[a-z0-9.-]+(?::\d+)?$/.test(origin));
  validate("RESULTS_SESSION_SECRET", /^[a-f0-9]{64}$/i.test(env.RESULTS_SESSION_SECRET ?? ""));
  validate("RESULTS_APPS_SCRIPT_SECRET", /^[a-f0-9]{64}$/i.test(env.RESULTS_APPS_SCRIPT_SECRET ?? ""));
  validate("RESULTS_APPS_SCRIPT_URL", /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(env.RESULTS_APPS_SCRIPT_URL ?? ""));
  validate("RESULTS_REDIS_URL", /^https:\/\/[\w.-]+\.upstash\.io$/.test(env.RESULTS_REDIS_URL ?? ""));
  validate("RESULTS_REDIS_TOKEN", Boolean(env.RESULTS_REDIS_TOKEN));
  validate("RESULTS_REDIS_NAMESPACE", /^[\w-]{1,50}$/.test(env.RESULTS_REDIS_NAMESPACE ?? ""));

  function limit(name: string, fallback: number) {
    const key = "RESULTS_LIMIT_" + name;
    const configured = env[key] ?? String(fallback);
    validate(key, /^\d{1,4}$/.test(configured) && Number(configured) >= 1);
    return Number(configured);
  }

  const limits = {
    sessionSearch: limit("SESSION_SEARCH", 15),
    sessionChallenge: limit("SESSION_CHALLENGE", 6),
    sessionVerify: limit("SESSION_VERIFY", 10),
    sessionResult: limit("SESSION_RESULT", 5),
    ipSearch: limit("IP_SEARCH", 120),
    ipChallenge: limit("IP_CHALLENGE", 90),
    ipResult: limit("IP_RESULT", 60),
  };
  if (invalid.length) {
    const names = invalid.join(", ");
    if (names !== reportedInvalidSettings) {
      reportedInvalidSettings = names;
      console.error(names);
    }
    throw unavailable();
  }

  return {
    origin, local,
    sessionSecret: Buffer.from(env.RESULTS_SESSION_SECRET!, "hex"),
    scriptUrl: env.RESULTS_APPS_SCRIPT_URL!, scriptSecret: env.RESULTS_APPS_SCRIPT_SECRET!,
    redisUrl: env.RESULTS_REDIS_URL!, redisToken: env.RESULTS_REDIS_TOKEN!,
    namespace: "g360:results:" + env.RESULTS_REDIS_NAMESPACE + ":",
    limits,
  };
}

export type Settings = ReturnType<typeof settings>;
