const headerAliases_ = {
  name: ['studentname', 'studentfullname', 'fullname', 'name'],
  standard: ['standard', 'std', 'grade'],
  medium: ['medium'],
  centre: ['center', 'centre', 'teachingcenter', 'teachingcentre'],
  seatNumber: ['seatno', 'seatnumber'],
  examCentre: ['examcenter', 'examcentre', 'examvenue', 'examinationcenter', 'examinationcentre'],
  examRoom: ['examclass', 'examroom'],
  pdfUrl: ['pdfurl', 'pdflink', 'hallticketpdfurl', 'hallticketpdflink', 'mergeddocurlhallticket'],
};

function normalize_(value) {
  return String(value == null ? '' : value).normalize('NFC').trim().replace(/\s+/gu, ' ');
}

function folded_(value) {
  return normalize_(value).toLowerCase();
}

function inputText_(value, max = 160) {
  if (typeof value !== 'string' || value.length > max || /[\x00-\x1f\x7f]/u.test(value)) {
    throw new Error('INVALID_INPUT');
  }
  return normalize_(value);
}

function mapHeaders_(headers) {
  const normalized = headers.map((header) => folded_(header).replace(/[^a-z0-9]/g, ''));
  const mapping = {};
  for (const [field, aliases] of Object.entries(headerAliases_)) {
    const indices = normalized.reduce((found, header, index) => {
      if (aliases.includes(header)) found.push(index);
      return found;
    }, []);
    const optional = field === 'examRoom' || field === 'examCentre';
    if (indices.length > 1 || (!optional && indices.length === 0)) throw new Error('INVALID_HEADERS');
    mapping[field] = indices[0];
  }
  return mapping;
}

function mapRows_(matrix) {
  const [headers, ...rows] = matrix;
  const columns = mapHeaders_(headers);
  const counts = { selectable: 0, missingIdentifiers: 0, duplicateIdentifiers: 0, missingFields: 0,
    blankRows: 0, validPdfReferences: 0, missingPdfReferences: 0, invalidPdfReferences: 0 };
  const candidates = [];
  const frequency = new Map();

  for (const row of rows) {
    if (!row.some((cell) => normalize_(cell))) {
      counts.blankRows++;
      continue;
    }
    const fields = {};
    for (const [field, column] of Object.entries(columns)) fields[field] = normalize_(row[column]);
    const { pdfUrl, ...student } = fields;
    const key = folded_(student.seatNumber);
    if (!key) {
      counts.missingIdentifiers++;
      continue;
    }
    frequency.set(key, (frequency.get(key) || 0) + 1);
    if (!student.name || !student.standard || student.seatNumber.length > 160 ||
        Object.values(student).some((value) => value.length > 240)) {
      counts.missingFields++;
      continue;
    }
    candidates.push({ student, pdfUrl, key });
  }

  counts.duplicateIdentifiers = [...frequency.values()].filter((count) => count > 1).length;
  const records = [];
  for (const { student, pdfUrl, key } of candidates) {
    if (frequency.get(key) !== 1) continue;
    const file = parseDriveUrl_(pdfUrl);
    if (file) counts.validPdfReferences++;
    else if (!pdfUrl) counts.missingPdfReferences++;
    else counts.invalidPdfReferences++;
    records.push({ ...student, file });
  }
  counts.selectable = records.length;
  return { records, counts };
}

function parseDriveUrl_(value) {
  // Apps Script V8 does not provide URL or URLSearchParams.
  const match = /^https:\/\/drive\.google\.com(\/[^?#]*)(?:\?([^#]*))?(?:#.*)?$/u.exec(value);
  if (!match) return null;
  const [, path, query = ''] = match;
  const params = {};
  try {
    for (const pair of query.split('&')) {
      const separator = pair.indexOf('=');
      if (separator === -1) continue;
      const key = decodeURIComponent(pair.slice(0, separator)).toLowerCase();
      if (key !== 'id' && key !== 'resourcekey') continue;
      if (Object.prototype.hasOwnProperty.call(params, key)) return null;
      params[key] = decodeURIComponent(pair.slice(separator + 1));
    }
  } catch {
    return null;
  }

  const filePath = /^\/file\/d\/([\w-]+)(?:\/(?:view|preview|edit))?\/?$/u.exec(path);
  const id = filePath ? filePath[1] : (/^\/(?:open|uc)$/u.test(path) ? params.id : '');
  if (!id || !/^[\w-]{10,128}$/u.test(id) || (filePath && params.id && params.id !== id)) return null;
  const resourceKey = params.resourcekey;
  if (resourceKey !== undefined && !/^[\w-]{1,256}$/u.test(resourceKey)) return null;
  return resourceKey ? { id, resourceKey } : { id };
}

function toMatch_(record) {
  const { name, seatNumber, standard, medium, centre } = record;
  return { name, studentRef: seatNumber, standard, medium, centre };
}

function uniqueLabels_(values) {
  const labels = new Map();
  for (const value of values) if (value && !labels.has(folded_(value))) labels.set(folded_(value), value);
  return [...labels.values()].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

function filterOptions_(records, input) {
  const standard = folded_(inputText_(input.standard));
  const medium = folded_(inputText_(input.medium));
  if (medium && !standard) throw new Error('INVALID_INPUT');
  const standardRows = records.filter((row) => standard && folded_(row.standard) === standard);
  const mediumRows = standardRows.filter((row) => medium && folded_(row.medium) === medium);
  return {
    standards: uniqueLabels_(records.map((row) => row.standard)),
    mediums: uniqueLabels_(standardRows.map((row) => row.medium)),
    centres: uniqueLabels_(mediumRows.map((row) => row.centre)),
  };
}

function findStudents_(records, input) {
  let matches;
  if (input.mode === 'name') {
    const name = folded_(inputText_(input.name, 100));
    if (Array.from(name).length < 2) throw new Error('INVALID_INPUT');
    matches = records.filter((row) => folded_(row.name).includes(name));
  } else if (input.mode === 'filters' && input.filters) {
    const standard = folded_(inputText_(input.filters.standard));
    const medium = folded_(inputText_(input.filters.medium));
    const centre = folded_(inputText_(input.filters.centre));
    if (!standard || (centre && !medium)) throw new Error('INVALID_INPUT');
    matches = records.filter((row) => folded_(row.standard) === standard &&
      (!medium || folded_(row.medium) === medium) && (!centre || folded_(row.centre) === centre));
  } else {
    throw new Error('INVALID_INPUT');
  }
  return { matches: matches.slice(0, 10).map(toMatch_), truncated: matches.length > 10 };
}
