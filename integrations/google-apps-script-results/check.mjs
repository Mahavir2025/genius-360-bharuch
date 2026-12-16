import { createHmac } from "node:crypto";

try {
  const { RESULTS_APPS_SCRIPT_URL: endpoint, RESULTS_APPS_SCRIPT_SECRET: secret } = process.env;
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(endpoint ?? "") ||
      !/^[a-f0-9]{64}$/i.test(secret ?? "")) throw Error();
  const payload = JSON.stringify({ operation: "health", dataset: "genius360", timestamp: Date.now() });
  const signature = createHmac("sha256", secret).update(payload).digest("hex");
  const signal = AbortSignal.timeout(12000);
  let response = await fetch(endpoint, {
    method: "POST", redirect: "manual", signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ payload, signature }),
  });
  if ([301, 302, 303].includes(response.status)) {
    const redirect = response.headers.get("location");
    if (!redirect || !/^https:\/\/script\.googleusercontent\.com\//.test(redirect)) throw Error();
    response = await fetch(redirect, { redirect: "error", signal });
  }
  if (!response.ok) throw Error();
  const result = await response.json();
  if (result.ok !== true || typeof result.sheet !== "string" || !Array.isArray(result.headers)) throw Error();
  console.log(JSON.stringify({
    sheet: result.sheet, columns: result.columns, headers: result.headers, headersValid: result.headersValid,
  }, null, 2));
  if (result.headersValid !== true) process.exitCode = 2;
} catch {
  console.error("Result header check failed. Check the signed endpoint, access settings and read-only Sheets service.");
  process.exitCode = 1;
}
