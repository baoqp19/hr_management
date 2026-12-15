export const workItemOwnerColors={
  '阿德':{color:'#93c5fd',background:'#172e54',border:'#3b70b5'},
  '庆璃':{color:'#c4b5fd',background:'#302250',border:'#795bb5'},
  '秋梅':{color:'#6ee7b7',background:'#123b32',border:'#278367'},
  '英诗':{color:'#f9a8d4',background:'#48233e',border:'#ac5184'},
  '茂丹':{color:'#fcd34d',background:'#42351b',border:'#99772c'},
  ALL:{color:'#cbd5e1',background:'#283345',border:'#64748b'},
};
export const workItemOwnerPhotos={
  '阿德':{src:'assets/images/work-owners/a-de.png',position:'53% 44%'},
  '庆璃':{src:'assets/images/work-owners/qing-li.png',position:'50% 40%'},
  '秋梅':{src:'assets/images/work-owners/qiu-mei.png',position:'50% 40%'},
  '茂丹':{src:'assets/images/work-owners/mao-dan.png',position:'50% 40%'},
  '英诗':{src:'assets/images/work-owners/ying-shi.png',position:'50% 40%'},
};
export const normalizeWorkItemOwner=owner=>owner==='茂但'?'茂丹':owner;
export function workItemOwnerStyle(owner) {
  const palette=workItemOwnerColors[normalizeWorkItemOwner(owner)]??workItemOwnerColors.ALL;
  return `color:${palette.color};background-color:${palette.background};border-color:${palette.border};`;
}
