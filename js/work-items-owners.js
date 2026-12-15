export const workItemOwnerColors={
  '阿德':{color:'#026AC4',background:'#E9F4FE',border:'#1091F1'},
  '庆璃':{color:'#026AC4',background:'#C8E5FB',border:'#026AC4'},
  '秋梅':{color:'#026AC4',background:'#E9FAEB',border:'#47BC61'},
  '英诗':{color:'#026AC4',background:'#FDFDFE',border:'#47BC61'},
  '茂丹':{color:'#026AC4',background:'#E9FAEB',border:'#1091F1'},
  ALL:{color:'#026AC4',background:'#FDFDFE',border:'#C8E5FB'},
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
