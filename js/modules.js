import { heading, icon, kpi, number, escapeHtml as e, dateLabel } from './utils.js';
import { trainingSamples, relationSamples } from '../data/mock-data.js';
export function renderBasicModule(type) {
  const training = type === 'training';
  const rows = training ? trainingSamples : relationSamples;
  const done = rows.filter(item => item.status === '已完成').length;
  return heading(training ? '培训管理' : '员工关系', training ? '帮助员工成长，让每一次学习都有收获。' : '连接团队与员工，共建有温度的工作环境。', '<span class="tag grey">阶段一 · 界面预览</span>') + `<div class="mode-strip"><span>${icon('info-circle')}此模块使用示例数据。后续将根据实际业务需求扩展。</span></div><div class="kpi-grid basic-stats">${[
    { label: training ? '培训计划' : '服务与活动', value: rows.length, icon: training ? 'mortarboard' : 'people' },
    { label: '待开展 / 进行中', value: rows.length - done, icon: 'clock-history', color: 'orange' },
    { label: '已完成', value: done, icon: 'check2-circle', color: 'green' },
  ].map(data => kpi({ ...data, unit: '项', meta: '示例数据 · 当前计划' })).join('')}</div><section class="panel"><div class="panel-head"><h2>${training ? '培训计划清单' : '员工关系工作清单'}</h2><span class="tag blue">示例</span></div><div class="table-responsive mt-3"><table class="table"><caption class="visually-hidden">${training ? '培训计划' : '员工关系'}示例列表</caption><thead><tr>${[training ? '培训项目' : '工作事项', '类别', '责任人', '计划日期', ...(training ? ['计划人数'] : []), '状态'].map(label => `<th scope="col">${label}</th>`).join('')}</tr></thead><tbody>${rows.map(row => `<tr><td data-user-content>${e(row.title)}</td><td><span class="tag ${training ? 'purple' : 'blue'}">${e(row.type)}</span></td><td data-user-content>${e(row.owner)}</td><td>${dateLabel(row.date)}</td>${training ? `<td>${number(row.count)} 人</td>` : ''}<td><span class="tag ${row.status === '已完成' ? 'green' : 'orange'}">${e(row.status)}</span></td></tr>`).join('')}</tbody></table></div><p class="data-caption">当前为基础界面预览，尚未接入真实业务数据。</p></section>`;
}
export function renderModules() {
  return heading('职能模块', '围绕人力资源核心职能，连接团队每一项工作。') + `<div class="module-directory">${[
    ['dl', 'person-plus', '', 'DL 招募管理', '直接员工招聘的编制、在职、每日新招与每周需求。'],
    ['idl', 'person-badge', 'purple', 'IDL 招募管理', 'BU1、BU3 与周边的招聘需求和工作进度。'],
    ['training', 'mortarboard', 'green', '培训管理', '查看培训计划、学习活动与培训安排。'],
    ['relations', 'people', 'orange', '员工关系', '跟进员工沟通、员工关怀与服务活动。'],
  ].map(([page, name, color, title, description]) => `<section class="panel directory-card"><span class="kpi-icon ${color}">${icon(name)}</span><h2>${title}</h2><p>${description}</p><a href="#${page}" class="btn btn-light">进入模块</a></section>`).join('')}</div>`;
}
