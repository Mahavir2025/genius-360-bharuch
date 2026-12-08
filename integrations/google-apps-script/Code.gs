function doPost(e) {
  let dataset;
  let stage = 'read_properties';
  try {
    const store = PropertiesService.getScriptProperties();
    const properties = store.getProperties();
    const secret = properties.HALL_TICKET_SERVICE_SECRET;
    if (!secret || secret.length < 32) return json_({ ok: false, error: 'UNAUTHORIZED' });

    stage = 'authenticate_request';
    const request = authenticate_(e, secret);
    if (!request) return json_({ ok: false, error: 'UNAUTHORIZED' });

    dataset = properties.HALL_TICKET_DATASET;
    if (!['synthetic', 'reference', 'genius360'].includes(dataset) || request.dataset !== dataset) {
      return json_({ ok: false, error: 'DATASET_MISMATCH' });
    }
    if (!['health', 'options', 'search', 'student', 'ticket'].includes(request.operation) ||
        !request.input || typeof request.input !== 'object' || Array.isArray(request.input)) {
      return json_({ ok: false, dataset, error: 'INVALID_INPUT' });
    }

    const spreadsheetId = properties.HALL_TICKET_SPREADSHEET_ID;
    const sheetName = properties.HALL_TICKET_SHEET_NAME;
    if (!spreadsheetId || !sheetName) return json_({ ok: false, dataset, error: 'CONFIGURATION' });

    let input = request.input;
    if (request.operation === 'ticket' || request.operation === 'student') {
      const studentRef = inputText_(input.studentRef);
      if (!studentRef) throw new Error('INVALID_INPUT');
      input = { studentRef };
    }

    const released = properties.HALL_TICKET_RELEASE_ENABLED === 'true';
    if (request.operation === 'ticket') {
      if (!released) return json_({ ok: false, dataset, error: 'TICKET_UNAVAILABLE' });

      stage = 'reserve_ticket';
      const retryAfterSeconds = reserveTicketRequest_(store, properties);
      if (retryAfterSeconds > 0) return json_({ ok: false, dataset, error: 'TOO_MANY_REQUESTS', retryAfterSeconds });
    }

    stage = 'read_sheet';
    // Quote the whole tab name to avoid named ranges and escape literal apostrophes.
    const range = `'${sheetName.replace(/'/g, "''")}'`;
    const { values: matrix = [] } = Sheets.Spreadsheets.Values.get(spreadsheetId, range, {
      majorDimension: 'ROWS',
      valueRenderOption: 'FORMATTED_VALUE',
    });
    if (!matrix.length) return json_({ ok: false, dataset, error: 'INVALID_HEADERS' });

    stage = 'map_rows';
    const { records, counts } = mapRows_(matrix);
    stage = 'run_operation';
    const data = runOperation_(request.operation, input, records, counts, released);
    return json_({ ok: true, dataset, data });
  } catch (error) {
    const known = ['INVALID_HEADERS', 'INVALID_INPUT', 'TICKET_UNAVAILABLE'];
    const message = error?.message;
    if (known.includes(message)) return json_({ ok: false, dataset, error: message });

    if (stage === 'read_sheet' && /(?:^|:\s*)Unable to parse range:/i.test(message || '')) {
      console.error(JSON.stringify({ stage, category: 'SHEETS_RANGE_INVALID' }));
      return json_({ ok: false, dataset, error: 'CONFIGURATION' });
    }

    const category = { read_sheet: 'SHEETS_READ_FAILED', reserve_ticket: 'TICKET_LIMIT_UNAVAILABLE' }[stage];
    console.error(JSON.stringify({ stage, category: category || 'UNEXPECTED_EXCEPTION' }));
    return json_({ ok: false, dataset, error: 'UNAVAILABLE' });
  }
}

function positiveSetting_(value, defaultValue, maximum) {
  if (value == null || value === '') return defaultValue;
  const number = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(number) || number < 1 || number > maximum) {
    throw new Error('Invalid traffic limit setting');
  }
  return number;
}

function reserveTicketRequest_(store, properties) {
  const limit = positiveSetting_(properties.HALL_TICKET_REQUEST_LIMIT, 10, 500);
  const windowMs = positiveSetting_(properties.HALL_TICKET_REQUEST_WINDOW_SECONDS, 300, 86400) * 1000;
  const key = 'HALL_TICKET_REQUEST_TIMESTAMPS';
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) throw new Error('Ticket traffic lock unavailable');

  try {
    const stored = JSON.parse(store.getProperty(key) ?? '[]');
    if (!Array.isArray(stored) || stored.length > 500 || stored.some((time) => !Number.isSafeInteger(time) || time < 0)) {
      throw new Error('Invalid ticket traffic state');
    }

    const now = Date.now();
    const recent = stored.filter((time) => time > now - windowMs).sort((a, b) => a - b);
    if (recent.length >= limit) {
      // A lower configured limit can require more than one timestamp to expire.
      const expires = recent[recent.length - limit] + windowMs;
      return Math.min(windowMs / 1000, Math.ceil((expires - now) / 1000));
    }

    recent.push(now);
    store.setProperty(key, JSON.stringify(recent));
    return 0;
  } finally {
    lock.releaseLock();
  }
}

function json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}

function authenticate_(event, secret) {
  const body = event && event.postData && event.postData.contents;
  if (typeof body !== 'string' || body.length > 8192) return null;
  try {
    const { payload, signature } = JSON.parse(body);
    if (typeof payload !== 'string' || !/^[a-f0-9]{64}$/.test(signature)) return null;
    const bytes = Utilities.computeHmacSha256Signature(payload, secret, Utilities.Charset.UTF_8);
    const expected = bytes.map((byte) => (byte & 255).toString(16).padStart(2, '0')).join('');
    let mismatch = 0;
    for (let i = 0; i < expected.length; i++) mismatch |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
    if (mismatch !== 0) return null;

    const request = JSON.parse(payload);
    if (!request || !Number.isSafeInteger(request.timestamp) || Math.abs(Date.now() - request.timestamp) > 90000) return null;
    return request;
  } catch {
    return null;
  }
}

function runOperation_(operation, input, records, counts, released) {
  if (operation === 'health') return { headersValid: true, released, ...counts };
  if (operation === 'options') return filterOptions_(records, input);
  if (operation === 'search') return findStudents_(records, input);

  // Ambiguous identifiers are excluded by mapRows_ before any lookup.
  const student = records.find((record) => record.seatNumber === input.studentRef);
  if (!student) throw new Error('TICKET_UNAVAILABLE');
  if (operation === 'student') return toMatch_(student);
  if (!student.file) throw new Error('TICKET_UNAVAILABLE');

  const { name, seatNumber, standard, medium, centre, examCentre, examRoom, file } = student;
  return { details: { name, seatNumber, standard, medium, centre, examCentre, examRoom }, file };
}
