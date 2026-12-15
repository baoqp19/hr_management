import {colors} from './charts.js';
import {t} from './i18n.js';
import {number, percent, escapeHtml as e, icon} from './utils.js';

// SVG keeps the same labels and chart pixels in the live report and PNG.
export function comparisonPanel(key,title,series,labels,rateLabel) {
  const max=Math.max(1,...series.flatMap(row=>row.slice(0,2)).filter(Number.isFinite));
  const ceiling=Math.ceil(max/4/10)*40 || 1;
  const rateMax=Math.max(key==='turnover-comparison' ? .01 : 1,...series.map(row=>row[2] || 0))*1.15;
  const y=value=>220-(value || 0)/ceiling*165;
  const ry=value=>220-(value || 0)/rateMax*165;
  const ticks=Array.from({length:5},(_,i)=>{
    const value=ceiling*i/4,top=y(value);
    return `<line x1="52" y1="${top}" x2="420" y2="${top}" stroke="${colors.grid}"/><text x="45" y="${top+5}" text-anchor="end">${number(value)}</text>${rateLabel ? `<text x="430" y="${top+5}">${percent(rateMax*i/4)}</text>` : ''}`;
  }).join('');
  const firstColor=key==='turnover-comparison' ? colors.cyan : colors.green;
  const bars=series.map((row,i)=>{
    const x=115+i*190;
    return row.slice(0,2).map((value,j)=>Number.isFinite(value) ? `<rect class="comparison-bar" style="--bar-delay:${i*120+j*70}ms" x="${x+j*55-45}" y="${y(value)}" width="53" height="${220-y(value)}" rx="4" fill="${j ? colors.blue : firstColor}"/><text class="comparison-value" x="${x+j*55-18}" y="${y(value)-8}" text-anchor="middle" fill="${colors.text}">${number(value)}</text>` : '').join('')+`<text x="${x+10}" y="249" text-anchor="middle">${i ? 'IDL' : 'DL'}</text>`;
  }).join('');
  const points=series.map((row,i)=>Number.isFinite(row[2]) ? `${125+i*190},${ry(row[2])}` : null);
  const line=points.every(Boolean) ? `<polyline class="comparison-line" pathLength="1" points="${points.join(' ')}" stroke="${colors.target}" stroke-width="3" fill="none"/>` : '';
  const rates=series.map((row,i)=>{
    if (!points[i]) return '';
    const label=`${i ? 'IDL' : 'DL'} ${percent(row[2])}`;
    const center=125+i*190, width=label.length*7+14;
    return `<g class="comparison-rate-label" font-size="12"><rect x="${center-width/2}" y="8" width="${width}" height="18" rx="5" fill="${colors.target}"/><text x="${center}" y="21" fill="${colors.text}" text-anchor="middle">${label}</text></g><circle cx="${center}" cy="${ry(row[2])}" r="5" fill="${colors.target}"/>`;
  }).join('');
  const changes=key==='turnover-comparison' ? series.map((row,i)=>{
    if (!row.slice(0,2).every(Number.isFinite) || row.length<2) return '';
    const delta=row[0]-row[1];
    const color=delta>0 ? colors.green : delta<0 ? colors.red : colors.primary;
    const label=`${i ? 'IDL' : 'DL'} ${delta>0 ? '↑ +' : delta<0 ? '↓ -' : ''}${number(Math.abs(delta))}`;
    const width=Math.max(104,label.length*10+24),center=125+i*190;
    return `<g class="comparison-change-label"><rect x="${center-width/2}" y="3" width="${width}" height="28" rx="8" fill="${colors.soft}"/><text x="${center}" y="23" fill="${color}" text-anchor="middle">${label}</text></g>`;
  }).join('') : '';
  return `<section class="overview-comparison" data-overview="${key}"><h3>${icon('bar-chart-line')}${t(title)}</h3><div class="comparison-legend"><span><i></i>${t(labels[0])}</span><span><i></i>${t(labels[1])}</span>${rateLabel ? `<span><i></i>${t(rateLabel)}</span>` : ''}</div><svg viewBox="0 0 500 265" role="img" aria-label="${e(t(title))}">${ticks}${bars}${line}${rates}${changes}</svg></section>`;
}
