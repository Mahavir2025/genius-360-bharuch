import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const code = readFileSync(new URL("../integrations/google-apps-script-results/Code.gs", import.meta.url), "utf8");
const headers = ["StudentName", "Standard", "SeatNo", "Marks", "Scholarship PR", "Rank"];
const offsets = [0, 1, 7, 14, 15, 16];
const sign = (secret, payload) => createHmac("sha256", secret).update(payload).digest("hex");

test("signed Apps Script health shows exact headers; snapshots are read-only and contain six formatted fields", () => {
  const secret = "a".repeat(64);
  const properties = {
    RESULTS_SERVICE_SECRET: secret, RESULTS_SPREADSHEET_ID: "fictional-sheet",
    RESULTS_SHEET_NAME: "g-360 nikunj sir", RESULTS_APPROVED_HEADERS_JSON: JSON.stringify(headers),
  };
  const calls = [];
  const cells = Array(17).fill("unselected");
  offsets.forEach((offset, index) => { cells[offset] = headers[index]; });
  const student = Array(17).fill("private-unselected-field");
  offsets.forEach((offset, index) => { student[offset] = ["Fictional Student", "7", "00008", "0", "15%", "2"][index]; });
  const context = vm.createContext({
    PropertiesService: { getScriptProperties: () => ({ getProperty: (key) => properties[key] }) },
    ContentService: { createTextOutput: (value) => ({ setMimeType: () => value }), MimeType: { JSON: "json" } },
    Utilities: { computeHmacSha256Signature: (payload, key) => [...Buffer.from(sign(key, payload), "hex")], Charset: { UTF_8: 1 } },
    Sheets: { Spreadsheets: { Values: { get(id, range, options) {
      calls.push([id, range, options.valueRenderOption]);
      return { values: range.endsWith("R1") ? [cells] : [cells, student, []] };
    } } } },
  });
  vm.runInContext(code, context);
  const request = (operation, auth = secret, timestamp = Date.now()) => {
    const payload = JSON.stringify({ operation, dataset: "genius360", timestamp });
    return JSON.parse(context.doPost({ postData: { contents: JSON.stringify({ payload, signature: sign(auth, payload) }) } }));
  };
  assert.equal(request("snapshot", "bad-key").error, "UNAUTHORIZED");
  assert.equal(request("snapshot", secret, Date.now() - 31_000).error, "UNAUTHORIZED");
  assert.equal(calls.length, 0);
  assert.deepEqual(request("health"), {
    ok: true, sheet: "g-360 nikunj sir", columns: ["B", "C", "I", "P", "Q", "R"], headers, headersValid: true,
  });
  assert.deepEqual(request("snapshot").rows, [["Fictional Student", "7", "00008", "0", "15%", "2"]]);
  assert.deepEqual(calls, [
    ["fictional-sheet", "'g-360 nikunj sir'!B1:R1", "FORMATTED_VALUE"],
    ["fictional-sheet", "'g-360 nikunj sir'!B1:R", "FORMATTED_VALUE"],
  ]);
  cells[15] = "Scholarship Pr";
  assert.equal(request("health").headersValid, false);
  assert.equal(request("snapshot").error, "INVALID_HEADERS");
  properties.RESULTS_APPROVED_HEADERS_JSON = JSON.stringify(headers.with(4, "Scholarship Pr"));
  assert.equal(request("snapshot").ok, true);
});
