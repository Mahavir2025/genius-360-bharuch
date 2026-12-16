import { createHmac, randomBytes, randomInt } from "node:crypto";
import { ResultError, unavailable, type Settings } from "./config";
import { captchaDigits, captchaSeconds, type CaptchaChallenge } from "./contracts";
import { captchaAudio, captchaImage } from "./captcha-media";
import { redis } from "./storage";

const answerDigest = (config: Settings, id: string, code: string) => createHmac("sha256", config.sessionSecret)
  .update("result-captcha:v1:" + id + ":" + code).digest("hex");
const key = (config: Settings, binding: string) => config.namespace + "captcha:v1:" + binding;

export async function createChallenge(config: Settings, binding: string): Promise<CaptchaChallenge> {
  const id = randomBytes(24).toString("base64url");
  const code = String(randomInt(10 ** captchaDigits)).padStart(captchaDigits, "0");
  const image = captchaImage(code);
  const audio = captchaAudio(code);
  const record = JSON.stringify({ id, digest: answerDigest(config, id, code), attempts: 0 });
  if (await redis(config, "SET", key(config, binding), record, "EX", captchaSeconds) !== "OK") throw unavailable();
  return { id, image, audio };
}

// The decision, attempt update and successful consumption must share one transaction.
const verify = [
  "local value = redis.call('GET', KEYS[1])",
  "if not value then return 'expired' end",
  "local record = cjson.decode(value)",
  "if record.id ~= ARGV[1] then return 'expired' end",
  "if record.attempts >= 3 then return 'locked' end",
  "if record.digest == ARGV[2] then",
  "  redis.call('DEL', KEYS[1])",
  "  return 0",
  "end",
  "record.attempts = record.attempts + 1",
  "redis.call('SET', KEYS[1], cjson.encode(record), 'KEEPTTL')",
  "if record.attempts == 3 then return 'locked' end",
  "return 3 - record.attempts",
].join("\n");

export async function verifyChallenge(config: Settings, binding: string, id: string, code: string) {
  const result = await redis(config, "EVAL", verify, 1, key(config, binding), id, answerDigest(config, id, code));
  if (result === "expired") throw new ResultError("CAPTCHA_EXPIRED", 403);
  if (result === "locked") throw new ResultError("CAPTCHA_LOCKED", 403);
  if (result !== 0 && result !== 1 && result !== 2) throw unavailable();
  return result;
}
