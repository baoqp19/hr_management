import {escapeHtml as e, icon} from './utils.js';
import {talentStats} from './talent-stats.js';

const palette=['#116b50','#16956b','#41bb8c','#84d7b4','#4b9ca6','#286376','#a2b6b1'];
const empty='<div class="talent-empty">暂无数据</div>';
const percent=(n,total)=>total && n!=null ? Math.round(100*n/total)+'%' : '—';
function metric(title,symbol,value,caption) {
  return `<article><div>${icon(symbol)}<span>${title}</span></div><b>${value??'—'}</b><small>${caption}</small></article>`;
}
const source=value=>`<span data-source-content title="${e(value)}">${e(value)}</span>`;
function bars(data,raw=false) {
  const max=Math.max(...data.map(([,n])=>n));
  if (!max) return empty;
  return `<div class="talent-bars">${data.map(([label,n])=>`<div>
    ${raw?source(label):`<span>${label}</span>`}<i><b style="width:${100*n/max}%"></b></i><strong>${n}</strong>
  </div>`).join('')}</div>`;
}
function ring(data,raw=false) {
  const total=data.reduce((sum,[,n])=>sum+n,0);
  if (!total) return empty;
  const groups=data.length>7 ? [...data.slice(0,6),['其他',data.slice(6).reduce((sum,[,n])=>sum+n,0)]] : data;
  let offset=0;
  const stops=groups.map(([,n],i)=>{
    const start=offset;
    offset+=n/total*100;
    return palette[i]+' '+start+'% '+offset+'%';
  });
  return `<div class="talent-ring"><div style="background:conic-gradient(${stops.join(',')})"><b>${total}</b></div>
    <ul>${groups.map(([label,n],i)=>`<li><i style="background:${palette[i]}"></i>
      ${raw && !(data.length>7 && i===6)?source(label):`<span>${label}</span>`}
      <strong>${n}</strong><small>${percent(n,total)}</small></li>`).join('')}</ul></div>`;
}
function chart(title,subtitle,body) {
  return `<article><div><h3>${title}</h3><small>${subtitle}</small></div>${body}</article>`;
}
export function talentDashboard(rows,all) {
  const s=talentStats(rows);
  const graduateRate=s.educationCounts.some(([label])=>!['未填写','其他'].includes(label))?percent(s.graduates,s.total):'—';
  const top=(label,items)=>items.length?`<div><span>${label}</span>${source(items[0][0])}<b>× ${items[0][1]}</b></div>`:'';
  return `<div class="talent-metrics">
    ${metric('当前人数','people',s.total,'<span>全部候选人</span> · '+all)}
    ${metric('本科及以上','mortarboard',graduateRate,'<span>已确认人数</span> · '+s.graduates)}
    ${metric('可再联系','telephone',s.recontact,'备选库 + NG + 已离职')}
    ${metric('在看机会','briefcase',s.looking,'可优先联系')}
    ${metric('平均工作年限','calendar3',s.average,'<span>已填年限人数</span> · '+s.knownYears)}
    ${metric('海外背景','globe2',s.overseas,'<span>占比</span> · '+percent(s.overseas,s.total))}
  </div>
  <div class="talent-insights">${icon('bar-chart-line')}<strong>人才概览</strong>
    ${top('热门岗位',s.roles)}${top('高频技能',s.skills)}${top('主要地区',s.cities)}
    ${s.total?'':'<span>暂无数据</span>'}
  </div>
  <div class="talent-graphs">
    ${chart('当前进度分布','人数',bars(s.progress))}
    ${chart('学历分布','人数 / 占比',ring(s.educationCounts))}
    ${chart('应聘岗位分布','Top 10',bars(s.roles,true))}
    ${chart('能力标签热度','Top 12',bars(s.skills,true))}
    ${chart('工作年限分布','人数',bars(s.distribution))}
    ${chart('地区分布','人数 / 占比',ring(s.cities,true))}
  </div>`;
}
