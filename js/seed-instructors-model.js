import { seedInstructors } from '../data/seed-instructors.js';

export const seedFields = ['participants', 'juniorInProgress', 'juniorCompleted', 'intermediateInProgress', 'intermediateCompleted', 'resigned'];
const validId = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(value);

export function initialSeedRecord() {
  return { id:'bu3', revision:null, rows:seedInstructors.sheets[1].rows.slice(0, -1).map((row, index) => ({
    id:`department-${index + 1}`, department:row[0],
    ...Object.fromEntries(seedFields.map((field, i) => [field, row[i + 1]])), notes:row[7] || '',
  })) };
}

export function validateSeedRecord(input, { remote = false } = {}) {
  // Firebase omits empty arrays. An existing empty record must stay empty after reload.
  const inputRows = input?.rows ?? (remote ? [] : null);
  if (!input || input.id !== 'bu3' || !Array.isArray(inputRows) || inputRows.length > 100) throw new Error('INVALID_SEED_DATA');
  const ids = new Set();
  const rows = inputRows.map(row => {
    if (!row || !validId(row.id) || ids.has(row.id) || typeof row.department !== 'string' || !row.department.trim() || row.department.length > 100) throw new Error('INVALID_SEED_DATA');
    ids.add(row.id);
    const clean = { id:row.id, department:row.department.trim() };
    for (const field of seedFields) {
      const value = row[field] ?? null;
      if (value !== null && (!Number.isSafeInteger(value) || value < 0 || value > 1000000)) throw new Error('INVALID_SEED_DATA');
      clean[field] = value;
    }
    const notes = row.notes ?? '';
    if (typeof notes !== 'string' || notes.length > 2000) throw new Error('INVALID_SEED_DATA');
    clean.notes = notes;
    return clean;
  });
  const revision = input.revision ?? null;
  if (revision !== null && !validId(revision)) throw new Error('INVALID_SEED_DATA');
  if (remote && (!revision || typeof input.updatedAt !== 'string' || !Number.isFinite(Date.parse(input.updatedAt)))) throw new Error('INVALID_SEED_DATA');
  return { id:'bu3', rows, revision, ...(remote ? { updatedAt:input.updatedAt } : {}) };
}

// A missing department count must stay visible in the corresponding total.
export function seedTotals(rows) {
  return seedFields.map(field => rows.some(row => row[field] == null) ? null : rows.reduce((sum, row) => sum + row[field], 0));
}

export function seedSheetView(sheet, record) {
  if (!record) return sheet;
  const original = initialSeedRecord();
  const rows = record.rows.map(row => {
    const index = original.rows.findIndex(item => item.id === row.id && item.department === row.department);
    const name = index < 0 ? row.department : sheet.rows[index][0];
    return [name, ...seedFields.map(field => row[field]), ...(sheet.id === 'departments' ? [row.notes || null] : [])];
  });
  const totals = seedTotals(record.rows);
  rows.push(['合计', ...totals, ...(sheet.id === 'departments' ? [null] : [])]);
  return { ...sheet, rows, ...(sheet.summary ? { summary:sheet.summary.map(([label], i) => [label, totals[i]]) } : {}) };
}
