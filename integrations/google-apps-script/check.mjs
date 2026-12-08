import { createHmac } from "node:crypto";

const { HALL_TICKET_APPS_SCRIPT_URL: endpoint, HALL_TICKET_APPS_SCRIPT_SECRET: secret,
  HALL_TICKET_DATASET: dataset } = process.env;

try {
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(endpoint ?? "") ||
    !secret || secret.length < 32 || !["synthetic", "reference", "genius360"].includes(dataset)) {
    throw new Error("Set the isolated Apps Script endpoint, service secret and dataset first.");
  }
  const payload = JSON.stringify({ operation: "health", input: {}, dataset, timestamp: Date.now() });
  const signature = createHmac("sha256", secret).update(payload).digest("hex");
  const signal = AbortSignal.timeout(12000);
  let response = await fetch(endpoint, {
    method: "POST", redirect: "manual", signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ payload, signature }),
  });
  if ([301, 302, 303].includes(response.status)) {
    const location = response.headers.get("location");
    if (!location || !/^https:\/\/script\.googleusercontent\.com\//.test(location)) {
      throw new Error("Unexpected response redirect. Check the deployment access settings.");
    }
    response = await fetch(location, { redirect: "error", signal });
  }
  if (!response.ok || !(response.headers.get("content-type") ?? "").startsWith("application/json")) {
    throw new Error("Apps Script returned a non-JSON response. Check the deployment and its permissions.");
  }
  const result = await response.json();
  if (result.ok !== true || result.dataset !== dataset || result.data?.headersValid !== true) {
    const known = ["UNAUTHORIZED", "DATASET_MISMATCH", "CONFIGURATION", "INVALID_HEADERS", "UNAVAILABLE"];
    throw new Error(`Health check failed (${known.includes(result.error) ? result.error : "INVALID_RESPONSE"}).`);
  }
  const counts = {};
  for (const key of ["selectable", "missingIdentifiers", "duplicateIdentifiers", "missingFields", "blankRows",
    "validPdfReferences", "missingPdfReferences", "invalidPdfReferences"]) {
    if (Number.isSafeInteger(result.data[key])) counts[key] = result.data[key];
  }
  console.log({ dataset, headersValid: true, released: result.data.released === true, ...counts });
} catch (error) {
  // Fetch errors can carry URLs in their cause. Print only controlled operator messages.
  const message = error instanceof Error ? error.message : "";
  const expected = /^(Set the isolated|Unexpected response redirect|Apps Script returned|Health check failed)/;
  console.error(expected.test(message) ? message : "Couldn’t complete the health check. Check network access and the deployment.");
  process.exitCode = 1;
}
