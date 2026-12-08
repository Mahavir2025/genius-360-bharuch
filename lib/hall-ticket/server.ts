import "server-only";
import { createHmac } from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";
import { errors, type ErrorCode } from "./contracts";

type Dataset = "synthetic" | "reference" | "genius360";
type ApiConfig = {
  mode: "api";
  dataset: Dataset;
  endpoint: URL;
  serviceSecret: string;
};
export type Config = { mode: "mock" } | ApiConfig;

export class ApiError extends Error {
  constructor(public code: ErrorCode, public retryAfterSeconds?: number) {
    super(code);
  }
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseUrl(value: string) {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

export function text(value: unknown, max = 160) {
  if (typeof value !== "string" || value.length > max || /[\u0000-\u001f\u007f]/u.test(value)) {
    throw new ApiError("INVALID_INPUT");
  }
  return value.normalize("NFC").trim().replace(/\s+/gu, " ");
}

export function config(): Config {
  const mode = process.env.HALL_TICKET_MODE || "mock";
  if (mode === "mock") return { mode };

  const dataset = process.env.HALL_TICKET_DATASET;
  const serviceSecret = process.env.HALL_TICKET_APPS_SCRIPT_SECRET;
  const endpoint = parseUrl(process.env.HALL_TICKET_APPS_SCRIPT_URL || "");

  if (mode !== "api" || (dataset !== "genius360" && dataset !== "reference" && dataset !== "synthetic") ||
    (dataset !== "genius360" && process.env.NODE_ENV === "production") ||
    !endpoint || endpoint.origin !== "https://script.google.com" || endpoint.username || endpoint.password ||
    !/^\/macros\/s\/[\w-]+\/exec$/.test(endpoint.pathname) || endpoint.search || endpoint.hash ||
    !serviceSecret || serviceSecret.length < 32) {
    throw new ApiError("UNAVAILABLE");
  }

  return { mode, dataset, endpoint, serviceSecret };
}

export function sign(secret: string, value: string) {
  return createHmac("sha256", secret).update(value).digest("hex");
}

export async function fetchUpstream(url: string | URL, init: RequestInit) {
  try {
    return await fetch(url, { ...init, cache: "no-store" });
  } catch (error) {
    throw new ApiError(error instanceof Error && /TimeoutError|AbortError/.test(error.name) ? "UPSTREAM_TIMEOUT" : "UNAVAILABLE");
  }
}

export async function upstreamJson(response: Response): Promise<unknown> {
  if (!response.ok || !/^application\/json(?:\s*;|$)/i.test(response.headers.get("content-type") || "")) {
    throw new ApiError("UNAVAILABLE");
  }
  try {
    return await response.json();
  } catch (error) {
    throw new ApiError(error instanceof Error && /TimeoutError|AbortError/.test(error.name) ? "UPSTREAM_TIMEOUT" : "UNAVAILABLE");
  }
}

export async function body(request: NextRequest) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host") ?? request.nextUrl.host;
  // Next.js can normalize the internal request hostname on a loopback listener.
  const expectedOrigin = `${request.nextUrl.protocol}//${host}`;
  if ((origin && origin !== expectedOrigin) || request.headers.get("sec-fetch-site") === "cross-site" ||
    !/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") || "")) {
    throw new ApiError("INVALID_INPUT");
  }

  const reader = request.body?.getReader();
  if (!reader) throw new ApiError("INVALID_INPUT");
  let bytes = 0;
  let json = "";
  const decoder = new TextDecoder();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 8192) {
        await reader.cancel();
        throw new ApiError("INVALID_INPUT");
      }
      json += decoder.decode(value, { stream: true });
    }
    const parsed: unknown = JSON.parse(json + decoder.decode());
    if (isObject(parsed)) return parsed;
  } catch {
    throw new ApiError("INVALID_INPUT");
  } finally {
    reader.releaseLock();
  }
  throw new ApiError("INVALID_INPUT");
}

export function reply(data: object, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}

export function routeError(error: unknown) {
  const code = error instanceof ApiError ? error.code : "UNAVAILABLE";
  const [status, message] = errors[code];
  const retryAfterSeconds = error instanceof ApiError ? error.retryAfterSeconds : undefined;
  const response = reply({ error: { code, message, retryAfterSeconds } }, status);
  if (retryAfterSeconds !== undefined) response.headers.set("Retry-After", String(retryAfterSeconds));
  return response;
}
