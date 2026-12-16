const RESULT_COLUMNS = ["B", "C", "I", "P", "Q", "R"];
const RESULT_OFFSETS = [0, 1, 7, 14, 15, 16]; // Within B:R.

function doPost(event) {
  const respond = (value) => ContentService.createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON);

  try {
    const properties = PropertiesService.getScriptProperties();
    const secret = properties.getProperty("RESULTS_SERVICE_SECRET");
    const contents = event && event.postData && event.postData.contents;
    if (!secret || !/^[a-f0-9]{64}$/i.test(secret) || !contents || contents.length > 1600) {
      return respond({ ok: false, error: "UNAUTHORIZED" });
    }
    const envelope = JSON.parse(contents);
    if (typeof envelope.payload !== "string" || !validSignature_(envelope, secret)) {
      return respond({ ok: false, error: "UNAUTHORIZED" });
    }
    const request = JSON.parse(envelope.payload);
    if (request.dataset !== "genius360" || !Number.isSafeInteger(request.timestamp) ||
        Math.abs(Date.now() - request.timestamp) > 30000 ||
        !["snapshot", "health"].includes(request.operation)) {
      return respond({ ok: false, error: "UNAUTHORIZED" });
    }

    const spreadsheetId = properties.getProperty("RESULTS_SPREADSHEET_ID");
    const sheet = properties.getProperty("RESULTS_SHEET_NAME");
    if (!spreadsheetId || !sheet) return respond({ ok: false, error: "CONFIGURATION" });
    const checkOnly = request.operation === "health";
    const range = "'" + sheet.replace(/'/g, "''") + "'!B" + (checkOnly ? "1:R1" : "1:R");
    const values = Sheets.Spreadsheets.Values.get(spreadsheetId, range, {
      valueRenderOption: "FORMATTED_VALUE",
    }).values || [];
    const headers = RESULT_OFFSETS.map((offset) => String((values[0] || [])[offset] || ""));
    const approved = JSON.parse(properties.getProperty("RESULTS_APPROVED_HEADERS_JSON") || "[]");
    const headersValid = Array.isArray(approved) && approved.length === RESULT_COLUMNS.length &&
      headers.every((header, index) => header.trim() && header === approved[index]);

    if (checkOnly) {
      return respond({ ok: true, sheet, columns: RESULT_COLUMNS, headers, headersValid });
    }
    if (!headersValid) return respond({ ok: false, error: "INVALID_HEADERS" });
    const rows = values.slice(1)
      .map((row) => RESULT_OFFSETS.map((offset) => String(row[offset] ?? "")))
      .filter((row) => row[0].trim() || row[2].trim());
    return respond({ ok: true, rows });
  } catch {
    return respond({ ok: false, error: "UNAVAILABLE" });
  }
}

function validSignature_(envelope, secret) {
  if (typeof envelope.signature !== "string" || !/^[a-f0-9]{64}$/.test(envelope.signature)) return false;
  const bytes = Utilities.computeHmacSha256Signature(envelope.payload, secret, Utilities.Charset.UTF_8);
  const expected = bytes.map((byte) => (byte & 255).toString(16).padStart(2, "0")).join("");
  let difference = 0;
  for (let i = 0; i < expected.length; i++) {
    difference |= expected.charCodeAt(i) ^ envelope.signature.charCodeAt(i);
  }
  return difference === 0;
}
