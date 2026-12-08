import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { blankOptionalRows, fixtureRows, makeScript, requestBody } from "./hall-ticket-fixtures.mjs";

test("authenticates and checks the dataset before opening the spreadsheet", () => {
  const script = makeScript();
  assert.equal(script.post('{"payload":"untrusted","signature":"invalid"}').error, "UNAUTHORIZED");
  assert.equal(script.post(requestBody("health", {}, { timestamp: Date.now() - 100000 })).error, "UNAUTHORIZED");
  assert.equal(script.post(requestBody("health", {}, { dataset: "reference" })).error, "DATASET_MISMATCH");
  assert.equal(script.reads.length, 0);
  const health = script.post(requestBody("health"));
  assert.deepEqual(health.data, {
    headersValid: true, released: true, selectable: 6, missingIdentifiers: 1, duplicateIdentifiers: 1,
    missingFields: 0, blankRows: 1, validPdfReferences: 4, missingPdfReferences: 1, invalidPdfReferences: 1,
  });
  assert.equal(script.reads.length, 1);
});

test("the Apps Script manifest enables Sheets v4 with only the read-only scope", () => {
  const manifest = JSON.parse(readFileSync(new URL("../integrations/google-apps-script/appsscript.json", import.meta.url), "utf8"));
  assert.deepEqual(manifest.dependencies.enabledAdvancedServices, [{ userSymbol: "Sheets", serviceId: "sheets", version: "v4" }]);
  assert.deepEqual(manifest.oauthScopes, ["https://www.googleapis.com/auth/spreadsheets.readonly"]);
});

test("reads a quoted tab as formatted rows and handles omitted trailing cells", () => {
  const values = [fixtureRows[0], fixtureRows[1].slice(0, 13), fixtureRows[2].slice(0, 9)];
  const script = makeScript(values, { HALL_TICKET_SHEET_NAME: "Exam's Sheet! A1" }, () => ({ values }));

  const withPdf = script.post(requestBody("ticket", { studentRef: "00051" }));
  assert.equal(withPdf.data.details.seatNumber, "00051");
  assert.deepEqual(withPdf.data.file, { id: "fixture-file-00051", resourceKey: "0-example" });
  assert.deepEqual(script.reads, [{
    spreadsheetId: "sample-spreadsheet",
    range: "'Exam''s Sheet! A1'",
    options: { majorDimension: "ROWS", valueRenderOption: "FORMATTED_VALUE" },
  }]);
  assert.equal(script.post(requestBody("ticket", { studentRef: "00052" })).error, "TICKET_UNAVAILABLE");
  const health = script.post(requestBody("health"));
  assert.equal(health.data.selectable, 2);
  assert.equal(health.data.missingPdfReferences, 1);
});

test("distinguishes an empty tab from a tab with valid headers and no student rows", () => {
  const empty = makeScript([]);
  assert.equal(empty.post(requestBody("health")).error, "INVALID_HEADERS");
  assert.deepEqual(empty.logs, []);

  const headersOnly = makeScript([fixtureRows[0]]).post(requestBody("health"));
  assert.equal(headersOnly.data.headersValid, true);
  assert.equal(headersOnly.data.selectable, 0);
});

test("reports a missing tab and logs only a controlled range diagnostic", () => {
  const script = makeScript([], { HALL_TICKET_SHEET_NAME: "Missing Fixture Tab" });
  assert.deepEqual(script.post(requestBody("health")), { ok: false, dataset: "genius360", error: "CONFIGURATION" });
  assert.deepEqual(script.logs.map((entry) => JSON.parse(entry)), [{ stage: "read_sheet", category: "SHEETS_RANGE_INVALID" }]);
});

test("sanitizes unexpected Sheets failures in responses and diagnostic logs", () => {
  const script = makeScript([], {}, () => {
    throw new Error("Fixture private value https://example.invalid/fixture.pdf");
  });
  assert.deepEqual(script.post(requestBody("health")), { ok: false, dataset: "genius360", error: "UNAVAILABLE" });
  assert.deepEqual(script.logs.map((entry) => JSON.parse(entry)), [{ stage: "read_sheet", category: "SHEETS_READ_FAILED" }]);
});

test("matches headers in any column order and fails on missing or ambiguous required headers", () => {
  const shuffled = fixtureRows.map((row) => [...row].reverse());
  shuffled[0][13] = " student full NAME ";
  assert.equal(makeScript(shuffled).post(requestBody("health")).ok, true);
  const invalid = fixtureRows.map((row) => [...row]);
  invalid[0][8] = "Unexpected";
  assert.equal(makeScript(invalid).post(requestBody("health")).error, "INVALID_HEADERS");
  invalid[0][8] = "Seat No";
  invalid[0][0] = "Seat Number";
  assert.equal(makeScript(invalid).post(requestBody("health")).error, "INVALID_HEADERS");
});

test("maps the exact Samarthya headers and uses only Column M for the PDF", () => {
  const headers = [
    "Sr.", "StudentName", "Standard", "Medium", "Batch", "Center", "MobileNumber", "Mother",
    "SeatNo", "ExamCenter", "ExamClass", "Merged Doc ID - Hall Ticket",
    "Merged Doc URL - Hall Ticket", "Link to merged Doc - Hall Ticket", "Document Merge Status - Hall Ticket",
  ];
  const row = [
    "001", "Samarthya Fixture Student", "10EM", "English Medium", "Fixture Batch", "Fixture Teaching Centre", "", "",
    "00071", "Fixture Exam Venue", "Room 12", "fixture-merged-doc-id",
    "https://drive.google.com/file/d/fixture-column-m-pdf/view?resourcekey=0-fixture",
    "https://drive.google.com/file/d/fixture-column-n-doc/view", "Fixture PDF created at 10:00",
  ];
  const settings = { HALL_TICKET_DATASET: "reference" };
  const lookup = requestBody("ticket", { studentRef: "00071" }, { dataset: "reference" });

  assert.deepEqual(makeScript([headers, row], settings).post(lookup), {
    ok: true,
    dataset: "reference",
    data: {
      details: {
        name: "Samarthya Fixture Student",
        seatNumber: "00071",
        standard: "10EM",
        medium: "English Medium",
        centre: "Fixture Teaching Centre",
        examCentre: "Fixture Exam Venue",
        examRoom: "Room 12",
      },
      file: { id: "fixture-column-m-pdf", resourceKey: "0-fixture" },
    },
  });

  const rowWithoutPdf = row.with(12, "");
  assert.equal(makeScript([headers, rowWithoutPdf], settings).post(lookup).error, "TICKET_UNAVAILABLE");
});

test("returns minimal distinct matches for duplicate names, skips ambiguous seats, and matches Gujarati", () => {
  const script = makeScript();
  const find = (name) => script.post(requestBody("search", { mode: "name", name })).data.matches;
  const matches = find("  mIrA    fixture ");
  assert.deepEqual(matches.map((student) => student.studentRef), ["00051", "00052"]);
  assert.deepEqual(Object.keys(matches[0]).sort(), ["centre", "medium", "name", "standard", "studentRef"]);
  assert.equal(find("વિદ્યાર્થી")[0].studentRef, "00053");
  assert.equal(find("Duplicate Fixture").length, 0);
  assert.equal(find("Missing Identifier").length, 0);
  assert.equal(find("No such person").length, 0);
  assert.equal(find("Numeric Fixture")[0].studentRef, "64");
});

test("scopes dependent options, combines filters, and caps broad results", () => {
  const script = makeScript();
  const options = (standard, medium) => script.post(requestBody("options", { standard, medium })).data;
  assert.deepEqual(options("", ""), { standards: ["5", "6"], mediums: [], centres: [] });
  assert.deepEqual(options("5", "english"), { standards: ["5", "6"], mediums: ["English", "Gujarati"], centres: ["Teaching Centre A"] });
  const search = script.post(requestBody("search", { mode: "filters", filters: { standard: "5", medium: "Gujarati", centre: "Teaching Centre B" } }));
  assert.deepEqual(search.data.matches.map(({ studentRef }) => studentRef), ["00053"]);
  const expanded = [fixtureRows[0], ...Array.from({ length: 12 }, (_, index) => {
    const row = [...fixtureRows[1]];
    row[8] = `test-${index}`;
    return row;
  })];
  const broad = makeScript(expanded).post(requestBody("search", { mode: "name", name: "Mira" })).data;
  assert.equal(broad.matches.length, 10);
  assert.equal(broad.truncated, true);
});

test("keeps valid rows searchable and downloadable with blank optional columns", () => {
  const script = makeScript(blankOptionalRows);
  const call = (operation, input) => script.post(requestBody(operation, input));
  const health = call("health").data;
  assert.equal(health.selectable, 6);
  assert.equal(health.validPdfReferences, 4);
  assert.equal(health.missingIdentifiers, 1);
  assert.equal(health.duplicateIdentifiers, 1);
  assert.equal(health.invalidPdfReferences, 1);

  const filters = { standard: "5", medium: "English", centre: "" };
  assert.deepEqual(call("options", filters).data, { standards: ["5", "6"], mediums: ["English", "Gujarati"], centres: [] });
  for (const query of [{ mode: "name", name: "Mira Fixture" }, { mode: "filters", filters }]) {
    const { matches } = call("search", query).data;
    assert.deepEqual(matches.map(({ studentRef, centre }) => ({ studentRef, centre })), [
      { studentRef: "00051", centre: "" }, { studentRef: "00052", centre: "" },
    ]);
  }

  const ticket = call("ticket", { studentRef: "00051" }).data;
  assert.equal(ticket.details.examCentre, "Exam Venue East");
  assert.equal(ticket.details.centre, "");
  assert.equal(ticket.details.examRoom, "");
  assert.equal(ticket.file.id, "fixture-file-00051");
  assert.equal(call("ticket", { studentRef: "00060" }).error, "TICKET_UNAVAILABLE");
  assert.equal(call("ticket", { studentRef: "00061" }).error, "TICKET_UNAVAILABLE");
});

test("offers populated centres alongside blank centre rows and filters exact matches", () => {
  const whitespaceCentre = blankOptionalRows[1].with(5, "   ");
  const script = makeScript([fixtureRows[0], whitespaceCentre, fixtureRows[2]]);
  const filters = { standard: "5", medium: "English", centre: "" };
  assert.deepEqual(script.post(requestBody("options", filters)).data.centres, ["Teaching Centre A"]);
  const find = (centre) => script.post(requestBody("search", { mode: "filters", filters: { ...filters, centre } }))
    .data.matches.map(({ studentRef }) => studentRef);
  assert.deepEqual(find(""), ["00051", "00052"]);
  assert.deepEqual(find("Teaching Centre A"), ["00052"]);
});

test("resolves PDFs from the selected seat and applies the release switch", () => {
  const script = makeScript();
  const ticket = (studentRef) => script.post(requestBody("ticket", { studentRef }));
  assert.deepEqual(ticket("00051").data.file, { id: "fixture-file-00051", resourceKey: "0-example" });
  assert.equal(ticket("00051").data.details.examCentre, "Exam Venue East");
  assert.equal(ticket("00051").data.details.centre, "Teaching Centre A");
  assert.equal(ticket("00052").data.file.id, "fixture-file-00052");
  assert.equal(ticket("00053").data.file.id, "fixture-file-00053");
  assert.equal(ticket("00060").error, "TICKET_UNAVAILABLE");
  assert.equal(ticket("00061").error, "TICKET_UNAVAILABLE");
  assert.equal(ticket("DUP-01").error, "TICKET_UNAVAILABLE");
  assert.equal(ticket("fixture-file-00051").error, "TICKET_UNAVAILABLE");
  assert.equal(script.post(requestBody("student", { studentRef: "00051" })).data.file, undefined);
  const paused = makeScript(fixtureRows, { HALL_TICKET_RELEASE_ENABLED: "false" });
  assert.equal(paused.post(requestBody("ticket", { studentRef: "00051" })).error, "TICKET_UNAVAILABLE");
});

test("rejects lookalike Drive URLs, invalid resource keys, and conflicting file identifiers", () => {
  const urls = [
    "http://drive.google.com/file/d/fixture-file-00051/view",
    "https://drive.google.com.invalid/file/d/fixture-file-00051/view",
    "https://drive.google.com@invalid.example/file/d/fixture-file-00051/view",
    "https://drive.google.com/drive/folders/fixture-file-00051",
    "https://drive.google.com/open?id=fixture-file-00051&id=fixture-file-00052",
    "https://drive.google.com/file/d/fixture-file-00051/view?resourcekey=%2Funsafe",
    "https://drive.google.com/file/d/fixture-file-00051/view?id=fixture-file-00052",
  ];
  for (const url of urls) {
    const row = [...fixtureRows[1]];
    row[12] = url;
    const result = makeScript([fixtureRows[0], row]).post(requestBody("ticket", { studentRef: "00051" }));
    assert.equal(result.error, "TICKET_UNAVAILABLE", url);
  }
});

test("shares ten lookup slots across executions and restores each slot as it expires", () => {
  const start = Date.now();
  let now = start;
  const traffic = { now: () => now };
  const first = makeScript(fixtureRows, {}, undefined, traffic);
  const second = makeScript(fixtureRows, {}, undefined, traffic);
  const lookup = (script) => script.post(requestBody("ticket", { studentRef: "00051" }, { timestamp: now }));

  assert.equal(lookup(first).ok, true);
  now += 5000;
  for (let i = 0; i < 9; i++) assert.equal(lookup(i % 2 === 0 ? first : second).ok, true);
  const filled = traffic.value;
  const rejected = lookup(second);
  assert.equal(rejected.error, "TOO_MANY_REQUESTS");
  assert.equal(rejected.retryAfterSeconds, 295);
  assert.equal(first.reads.length + second.reads.length, 10);

  now = start + 299000;
  assert.equal(lookup(first).retryAfterSeconds, 1);
  assert.equal(traffic.value, filled);
  now += 1000;
  assert.equal(lookup(second).ok, true);
  assert.equal(lookup(first).retryAfterSeconds, 5);
  assert.equal(JSON.parse(traffic.value).length, 10);
  assert.equal(traffic.locked, false);
});

test("applies configurable limits only to admitted ticket lookups", () => {
  let now = Date.now();
  const traffic = { now: () => now };
  const settings = { HALL_TICKET_REQUEST_LIMIT: "1", HALL_TICKET_REQUEST_WINDOW_SECONDS: "4" };
  const script = makeScript(fixtureRows, settings, undefined, traffic);
  const call = (operation, input, target = script) => target.post(requestBody(operation, input, { timestamp: now }));
  const student = { studentRef: "00051" };

  const paused = makeScript(fixtureRows, { ...settings, HALL_TICKET_RELEASE_ENABLED: "false" }, undefined, traffic);
  assert.equal(call("ticket", student, paused).error, "TICKET_UNAVAILABLE");
  assert.equal(paused.reads.length, 0);
  assert.equal(call("ticket", { studentRef: " " }).error, "INVALID_INPUT");
  assert.equal(script.post('{"payload":"invalid","signature":"invalid"}').error, "UNAUTHORIZED");
  assert.equal(call("health", {}).ok, true);
  assert.equal(call("options", { standard: "", medium: "" }).ok, true);
  assert.equal(call("search", { mode: "name", name: "Mira" }).ok, true);
  assert.equal(call("student", student).ok, true);
  assert.equal(traffic.value, undefined);

  assert.equal(call("ticket", { studentRef: "00060" }).error, "TICKET_UNAVAILABLE");
  assert.equal(call("ticket", student).retryAfterSeconds, 4);
  assert.equal(call("search", { mode: "name", name: "Mira" }).ok, true);
  now += 4000;
  assert.equal(call("ticket", student).ok, true);
  assert.deepEqual(JSON.parse(traffic.value), [now]);
});

test("fails closed before Sheets reads when the lock or property write fails", () => {
  const traffic = { locked: true };
  const script = makeScript(fixtureRows, {}, undefined, traffic);
  const lookup = () => script.post(requestBody("ticket", { studentRef: "00051" }));
  assert.equal(lookup().error, "UNAVAILABLE");
  assert.equal(traffic.locked, true);
  traffic.locked = false;
  traffic.failWrite = true;
  assert.equal(lookup().error, "UNAVAILABLE");
  assert.equal(traffic.locked, false);
  assert.equal(script.reads.length, 0);
  assert.deepEqual(script.logs.map((entry) => JSON.parse(entry)), Array.from({ length: 2 }, () => ({
    stage: "reserve_ticket", category: "TICKET_LIMIT_UNAVAILABLE",
  })));
  traffic.failWrite = false;
  assert.equal(lookup().ok, true);
});
