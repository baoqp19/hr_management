import { dateOffset, today } from '../js/utils.js';


export function createMockTasks() {

  const rows = [
    ['完成本周 DL 招募需求确认', 'recruitment', '林安', 1, 'high', 75, 'inprogress'],
    ['十二月新员工入职培训安排', 'training', '陈明', 2, 'high', 60, 'inprogress'],
    ['员工满意度调研方案整理', 'relations', '阮玲', 3, 'medium', 40, 'inprogress'],
    ['更新 IDL 招聘需求汇总表', 'recruitment', '林安', -1, 'high', 80, 'inprogress'],
    ['月度考勤资料核对与归档', 'operations', '黄芳', 4, 'medium', 30, 'inprogress'],
    ['第四季度培训资料归档', 'training', '陈明', -2, 'medium', 100, 'done'],
    ['员工沟通活动准备', 'relations', '阮玲', 5, 'low', 0, 'todo'],
    ['BU3 岗位需求沟通', 'recruitment', '林安', -2, 'high', 50, 'inprogress'],
    ['更新员工服务常见问题', 'relations', '黄芳', -3, 'low', 100, 'done'],
    ['新员工培训反馈整理', 'training', '陈明', -1, 'medium', 100, 'done'],
    ['下月人事工作计划', 'operations', '黄芳', 7, 'medium', 0, 'todo'],
    ['完成本月入职资料检查', 'operations', '黄芳', -4, 'low', 100, 'done'],
  ];
  return rows.map(([title, category, owner, due, priority, progress, status], i) => ({ id: `sample-${i + 1}`, title, category, owner, dueDate: dateOffset(due), priority, progress, status, createdAt: dateOffset(-10), completedAt: status === 'done' ? dateOffset(due) : null }));
}


export function mockRecruitment(module) {
  const date = today();
  let records;
  if (module === 'idl') {
    records = [
      { group: 'BU1', budget: 220, active: 204, demand: 20, hired: 14, pending: 6, achievement: .70 },
      { group: 'BU3', budget: 180, active: 162, demand: 18, hired: 12, pending: 6, achievement: .6667 },
      { group: '周边', budget: 90, active: 84, demand: 8, hired: 6, pending: 2, achievement: .75 },
      { group: 'IDL 合计', budget: 490, active: 450, demand: 46, hired: 32, pending: 14, achievement: .6957, isTotal: true },
    ].map(row => ({ date, rowType: 'snapshot', isTotal: false, ...row }));
  } else {
    records = [
      { group: 'BU1', budget: 1600, active: 1482, demand: 100, newHires: 22 },
      { group: 'BU3', budget: 1200, active: 1106, demand: 80, newHires: 16 },
      { group: '周边', budget: 400, active: 372, demand: 20, newHires: 4 },
      { group: 'DL 合计', budget: 3200, active: 2960, demand: 200, newHires: 42, isTotal: true },
    ].map(row => ({ date, rowType: 'snapshot', isTotal: false, ...row }));
    [26, 32, 24, 38, 31, 36, 42].forEach((newHires, i) => records.push({ date: dateOffset(i - 6), group: 'DL 合计', rowType: 'daily', newHires, isTotal: true }));
    [150, 180, 160, 200].forEach((demand, i) => records.push({ date: dateOffset((i - 3) * 7), week: `第 ${i + 1} 周`, group: 'DL 合计', rowType: 'weekly', demand, isTotal: true }));
  }
  return { module, source: 'demo', records, warnings: [], syncedAt: new Date().toISOString() };
}
export const trainingSamples = [
  { title: '新员工入职培训', type: '入职培训', owner: '陈明', date: dateOffset(2), count: 32, status: '待开展' },
  { title: '生产安全与合规基础', type: '通用培训', owner: '黄芳', date: dateOffset(4), count: 48, status: '待开展' },
  { title: '团队沟通与协作', type: '技能培训', owner: '阮玲', date: dateOffset(-2), completionDate:dateOffset(-2), count: 24, status: '已完成' },
];
export const relationSamples = [
  { title: '员工意见收集与反馈', type: '员工沟通', owner: '阮玲', date: dateOffset(3), status: '进行中' },
  { title: '十二月员工关怀活动', type: '员工关怀', owner: '黄芳', date: dateOffset(8), status: '筹备中' },
  { title: '员工服务指南更新', type: '员工服务', owner: '阮玲', date: dateOffset(-2), status: '已完成' },
];
