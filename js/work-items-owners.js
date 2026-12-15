export const workItemOwnerColors={
  '阿德':{color:'#93c5fd',background:'#172e54',border:'#3b70b5'},
  '庆璃':{color:'#c4b5fd',background:'#302250',border:'#795bb5'},
  '秋梅':{color:'#6ee7b7',background:'#123b32',border:'#278367'},
  '英诗':{color:'#f9a8d4',background:'#48233e',border:'#ac5184'},
  '茂但':{color:'#fcd34d',background:'#42351b',border:'#99772c'},
  ALL:{color:'#cbd5e1',background:'#283345',border:'#64748b'},
};
export function workItemOwnerStyle(owner) {
  const palette=workItemOwnerColors[owner]??workItemOwnerColors.ALL;
  return `color:${palette.color};background-color:${palette.background};border-color:${palette.border};`;
}
