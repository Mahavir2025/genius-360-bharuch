import type { Publication } from "./contracts";

export function publication(now = Date.now()): Publication {
  const setting = process.env.RESULTS_PUBLICATION ?? "off";
  const siteKey = process.env.RESULTS_TURNSTILE_SITE_KEY;
  if (!siteKey) return { open: false };
  if (setting === "provisional") return { open: true, siteKey };
  const scheduled = /^provisional@(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:Z|[+-]\d\d:\d\d))$/.exec(setting);
  if (!scheduled) return { open: false };
  const startsAt = Date.parse(scheduled[1]);
  if (!Number.isFinite(startsAt)) return { open: false };
  if (startsAt <= now) return { open: true, siteKey };
  return { open: false, refreshIn: Math.max(1, Math.ceil((startsAt - now) / 1000)) };
}

export class ResultError extends Error {
  constructor(readonly code: string, readonly status: number, readonly retryAfter?: number) {
    super(code);
  }
}

export const unavailable = (retryAfter = 5) => new ResultError("UNAVAILABLE", 503, retryAfter);

export function settings() {
  const env = process.env;
  const origin = env.RESULTS_ORIGIN ?? "";
  const local = !env.VERCEL && /^http:\/\/127\.0\.0\.1:\d+$/.test(origin);
  if (!(local || /^https:\/\/[a-z0-9.-]+(?::\d+)?$/.test(origin)) ||
      !/^[a-f0-9]{64}$/i.test(env.RESULTS_SESSION_SECRET ?? "") ||
      !/^[a-f0-9]{64}$/i.test(env.RESULTS_APPS_SCRIPT_SECRET ?? "") ||
      !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(env.RESULTS_APPS_SCRIPT_URL ?? "") ||
      !/^https:\/\/[\w.-]+\.upstash\.io$/.test(env.RESULTS_REDIS_URL ?? "") ||
      !env.RESULTS_REDIS_TOKEN || !env.RESULTS_TURNSTILE_SECRET ||
      !/^[\w-]{1,50}$/.test(env.RESULTS_REDIS_NAMESPACE ?? "")) throw unavailable();

  function limit(name: string, fallback: number) {
    const configured = env["RESULTS_LIMIT_" + name] ?? String(fallback);
    if (!/^\d{1,4}$/.test(configured) || Number(configured) < 1) throw unavailable();
    return Number(configured);
  }

  return {
    origin, local, hostname: new URL(origin).hostname,
    sessionSecret: Buffer.from(env.RESULTS_SESSION_SECRET!, "hex"),
    scriptUrl: env.RESULTS_APPS_SCRIPT_URL!, scriptSecret: env.RESULTS_APPS_SCRIPT_SECRET!,
    redisUrl: env.RESULTS_REDIS_URL!, redisToken: env.RESULTS_REDIS_TOKEN!,
    namespace: "g360:results:" + env.RESULTS_REDIS_NAMESPACE + ":",
    turnstileSecret: env.RESULTS_TURNSTILE_SECRET,
    limits: {
      sessionSearch: limit("SESSION_SEARCH", 15),
      sessionVerify: limit("SESSION_VERIFY", 10),
      sessionResult: limit("SESSION_RESULT", 5),
      ipSearch: limit("IP_SEARCH", 120),
      ipResult: limit("IP_RESULT", 60),
    },
  };
}

export type Settings = ReturnType<typeof settings>;
