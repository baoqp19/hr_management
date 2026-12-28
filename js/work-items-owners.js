export const workItemOwnerColors={
  '阿德':{color:'#007E3A',background:'#F5FAF7',border:'#00B14F'},
  '庆璃':{color:'#007E3A',background:'#E5F7ED',border:'#007E3A'},
  '秋梅':{color:'#007E3A',background:'#E5F8F1',border:'#0CA875'},
  '英诗':{color:'#007E3A',background:'#F5FAF7',border:'#0CA875'},
  '茂丹':{color:'#007E3A',background:'#E5F8F1',border:'#00B14F'},
  ALL:{color:'#007E3A',background:'#F5FAF7',border:'#E5F7ED'},
};
export const workItemOwnerPhotos={
  '阿德':{src:'assets/images/work-owners/a-de.png',position:'53% 44%'},
  '庆璃':{src:'assets/images/work-owners/qing-li.png',position:'50% 40%'},
  '秋梅':{src:'assets/images/work-owners/qiu-mei.png',position:'50% 40%'},
  '茂丹':{src:'assets/images/work-owners/mao-dan.png',position:'50% 40%'},
  '英诗':{src:'assets/images/work-owners/ying-shi.png',position:'50% 40%'},
};
export const normalizeWorkItemOwner=owner=>owner==='茂但'?'茂丹':owner;
// Keep the existing string field for single owners and ALL.
export const ownerNames=value=>typeof value==='string'?value.split('、'):[];
export function validWorkOwners(value,members) {
  if(value==='ALL')return true;
  const names=ownerNames(value);
  return names.length>0 && names.length<=members.size && new Set(names).size===names.length &&
    names.every(name=>members.has(name));
}
export const assignedTo=(value,name)=>value==='ALL'||ownerNames(value).includes(name);
export function workItemOwnerStyle(owner) {
  const palette=workItemOwnerColors[normalizeWorkItemOwner(owner)]??workItemOwnerColors.ALL;
  return `color:${palette.color};background-color:${palette.background};border-color:${palette.border};`;
}
