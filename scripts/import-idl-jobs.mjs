import XLSX from 'xlsx';
import { readFileSync, writeFileSync } from 'node:fs';

const sheet = XLSX.read(readFileSync(process.argv[2])).Sheets.Sheet1;
const [header, ...rows] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
if (header.join('|') !== '增补BU|增补部门名称|岗位名称|工作职责|任职资格') throw Error('Unexpected JD columns');
const unique = new Map();
for (const [, department, ...fields] of rows) {
  const [title, duties, requirements] = fields.map(value => String(value).replace(/\r\n?/g, '\n').trim());
  if (!title || !duties || !requirements) throw Error('Incomplete JD: ' + title);
  const support = /^(人资|会计|关务|采购|机电)/.test(department) || /^(安保|行政|EHS|水处理)/.test(title);
  const job = { group: support ? '周边' : 'BU', title, duties, requirements };
  unique.set(JSON.stringify(job), job);
}
const jobs = [...unique.values()].sort((a, b) => a.group.localeCompare(b.group, 'en') || a.title.localeCompare(b.title, 'zh'));
writeFileSync(new URL('../server/idl-jobs.js', import.meta.url), 'export default [\n' + jobs.map(job => '  ' + JSON.stringify(job)).join(',\n') + '\n];\n');
console.log(rows.length, jobs.length, jobs.filter(j => j.group === 'BU').length, jobs[0].group);
