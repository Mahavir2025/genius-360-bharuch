import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";

const directory = new URL("../integrations/google-apps-script/", import.meta.url);
const code = ["Students.gs", "Code.gs"].map((name) => readFileSync(new URL(name, directory), "utf8")).join("\n");
export const fixtureRows = readFileSync(new URL("fixtures/students.csv", directory), "utf8")
  .trimEnd().split(/\r?\n/).map((line) => line.split(","));

export const blankOptionalRows = fixtureRows.map((row, index) => index === 0 ? row : row.map((value, column) =>
  [4, 5, 10].includes(column) ? "" : value,
));

export const fixtureEnv = {
  HALL_TICKET_MODE: "api",
  HALL_TICKET_DATASET: "genius360",
  HALL_TICKET_APPS_SCRIPT_URL: "https://script.google.com/macros/s/SYNTHETIC_FIXTURE/exec",
  HALL_TICKET_APPS_SCRIPT_SECRET: "test-only-apps-script-secret-with-length",
};

export function sign(value, secret = fixtureEnv.HALL_TICKET_APPS_SCRIPT_SECRET) {
  return createHmac("sha256", secret).update(value).digest("hex");
}

export function requestBody(operation, input = {}, extra = {}) {
  const payload = JSON.stringify({ operation, input, dataset: "genius360", timestamp: Date.now(), ...extra });
  return JSON.stringify({ payload, signature: sign(payload) });
}

export function makeScript(rows = fixtureRows, overrides = {}, readValues, traffic = {}) {
  const properties = {
    HALL_TICKET_SPREADSHEET_ID: "sample-spreadsheet",
    HALL_TICKET_SHEET_NAME: "Synthetic HallTicket",
    HALL_TICKET_SERVICE_SECRET: fixtureEnv.HALL_TICKET_APPS_SCRIPT_SECRET,
    HALL_TICKET_DATASET: "genius360",
    HALL_TICKET_RELEASE_ENABLED: "true",
    ...overrides,
  };
  const reads = [];
  const logs = [];
  let ownsLock = false;
  const store = {
    getProperties: () => ({ ...properties }),
    getProperty(key) {
      assert.equal(key, "HALL_TICKET_REQUEST_TIMESTAMPS");
      assert.equal(ownsLock, true);
      return traffic.value ?? null;
    },
    setProperty(key, value) {
      assert.equal(key, "HALL_TICKET_REQUEST_TIMESTAMPS");
      assert.equal(ownsLock, true);
      if (traffic.failWrite) throw new Error("Fixture storage failure");
      traffic.value = value;
    },
  };
  const context = createContext({
    Date: { now: traffic.now ?? Date.now },
    PropertiesService: { getScriptProperties: () => store },
    LockService: { getScriptLock: () => ({
      tryLock(timeout) {
        assert.equal(timeout, 1000);
        if (traffic.locked) return false;
        ownsLock = true;
        traffic.locked = true;
        return true;
      },
      releaseLock() {
        assert.equal(ownsLock, true);
        ownsLock = false;
        traffic.locked = false;
      },
    }) },
    ContentService: { MimeType: { JSON: "json" }, createTextOutput: (json) => ({ setMimeType: () => json }) },
    Utilities: {
      Charset: { UTF_8: "UTF-8" },
      computeHmacSha256Signature: (value, secret) => [...createHmac("sha256", secret).update(value).digest()].map((byte) => byte > 127 ? byte - 256 : byte),
    },
    Sheets: { Spreadsheets: { Values: { get: (spreadsheetId, range, options) => {
      assert.equal(ownsLock, false);
      reads.push({ spreadsheetId, range, options: { ...options } });
      if (readValues) return readValues(range);
      if (range !== "'Synthetic HallTicket'") {
        throw new Error(`API call to sheets.spreadsheets.values.get failed with error: Unable to parse range: ${range}`);
      }
      return rows.length ? { values: rows } : {};
    } } } },
    console: { error: (message) => logs.push(message) },
  });
  runInContext(code, context);
  return {
    reads,
    logs,
    post: (contents) => JSON.parse(context.doPost({ postData: { contents } })),
  };
}
