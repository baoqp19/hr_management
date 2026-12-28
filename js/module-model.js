import { validateModulePhotos } from './module-photos.js';
export const moduleTypes = ['training', 'relations', 'projects'];
export const moduleStatuses = ['待开展', '筹备中', '进行中', '已完成'];
export const eventSections = ['injury', 'penalty'];
export const relationSections = ['cases', 'activities', ...eventSections];
export const relationCaseTypes = ['咨询', '异常'];
// Legacy relation records keep their original fields; explicit consultation types enter the case list.
export const relationSection = entry => entry.relationSection ?? (relationCaseTypes.includes(entry.type) ? 'cases' : 'activities');
export const validModuleId = id => typeof id === 'string' && /^[\w-]{1,80}$/.test(id);

export function validateModuleDeletion(input) {
  if (!input || !validModuleId(input.id) || !moduleTypes.includes(input.module)
    || !validModuleId(input.revision)) throw new Error('INVALID_MODULE_ENTRY');
  return {id:input.id, module:input.module, revision:input.revision};
}

export function validateModuleEntry(input, { remote = false } = {}) {
  if (!input || !validModuleId(input.id) || !moduleTypes.includes(input.module)
    || !moduleStatuses.includes(input.status)) throw new Error('INVALID_MODULE_ENTRY');
  const text = (value, limit) => {
    if (typeof value !== 'string' || !value.trim() || value.trim().length > limit) throw new Error('INVALID_MODULE_ENTRY');
    return value.trim();
  };
  const validDate = value => typeof value === 'string' && /^20\d{2}-\d{2}-\d{2}$/.test(value)
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
  if (input.module === 'projects') {
    const {progress} = input;
    const deadline = input.deadline || null;
    const revision = input.revision ?? null;
    if (!Number.isInteger(progress) || progress < 0 || progress > 100
      || (deadline !== null && !validDate(deadline)) || (progress < 100 && !deadline)
      || (revision !== null && !validModuleId(revision))
      || (remote && (!revision || typeof input.updatedAt !== 'string' || !Number.isFinite(Date.parse(input.updatedAt))))) throw new Error('INVALID_MODULE_ENTRY');
    return {id:input.id, module:'projects', title:text(input.title,200), owner:text(input.owner,100),
      progress, deadline, status:progress === 100 ? '已完成' : '进行中', revision,
      ...(remote ? {updatedAt:input.updatedAt} : {})};
  }
  const event = input.module === 'relations' && eventSections.includes(input.relationSection);
  const optionalDate = event || input.module === 'training';
  const date = optionalDate && (input.date === '' || input.date === undefined) ? null : input.date;
  if (!(optionalDate && date === null) && !validDate(date)) throw new Error('INVALID_MODULE_ENTRY');
  const completionDate = input.completionDate === '' ? null : (input.completionDate ?? null);
  if (completionDate !== null && !validDate(completionDate)) throw new Error('INVALID_MODULE_ENTRY');
  const count = (input.module === 'training' || relationSection(input) === 'activities') ? (input.count ?? null) : null;
  if (count !== null && (!Number.isSafeInteger(count) || count < 0 || count > 1000000)) throw new Error('INVALID_MODULE_ENTRY');
  const revision = input.revision ?? null;
  if (revision !== null && !validModuleId(revision)) throw new Error('INVALID_MODULE_ENTRY');
  if (remote && (!revision || typeof input.updatedAt !== 'string' || !Number.isFinite(Date.parse(input.updatedAt)))) throw new Error('INVALID_MODULE_ENTRY');
  if (event) return {
    id:input.id, module:'relations', relationSection:input.relationSection, date,
    employeeId:text(input.employeeId,80), name:input.name ? text(input.name,120) : '',
    detail:input.detail ? text(input.detail,2000) : '', status:input.status, revision,
    ...(remote ? {updatedAt:input.updatedAt} : {})
  };
  const photos = validateModulePhotos(input.photos);
  const relations = input.module === 'relations';
  const section = relations ? relationSection(input) : null;
  if (relations && (!relationSections.includes(section) || (section === 'cases' && !relationCaseTypes.includes(input.type)))) throw new Error('INVALID_MODULE_ENTRY');
  const type = relations && section === 'activities' && (input.type === undefined || input.type === null || input.type === '') ? '员工活动' : input.type;
  const completionNotes = input.completionNotes ?? '';
  if (relations && (typeof completionNotes !== 'string' || completionNotes.length > 2000)) throw new Error('INVALID_MODULE_ENTRY');
  return { id:input.id, module:input.module, title:text(input.title, 200), type:text(type, 80), owner:text(input.owner, 100),
    ...(relations ? {relationSection:section, completionNotes:completionNotes.trim()} : {}),
    date, count, photos, completionDate, status:input.status, revision, ...(remote ? { updatedAt:input.updatedAt } : {}) };
}

export function validateModuleEntries(entries) {
  if (!Array.isArray(entries)) throw new Error('INVALID_MODULE_ENTRY');
  const rows = entries.map(entry => validateModuleEntry(entry, { remote:true }));
  if (new Set(rows.map(row => row.id)).size !== rows.length) throw new Error('INVALID_MODULE_ENTRY');
  return rows.sort((a, b) => (a.date || a.completionDate || '').localeCompare(b.date || b.completionDate || '') || a.id.localeCompare(b.id));
}
