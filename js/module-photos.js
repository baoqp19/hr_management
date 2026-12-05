export const maxModulePhotos = 4;
export const maxModulePhotoBytes = 200 * 1024;
export const maxModuleBodyBytes = Math.ceil(maxModulePhotoBytes * 4 / 3) * maxModulePhotos + 16384;

export function validateModulePhotos(value) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > maxModulePhotos) throw new Error('INVALID_MODULE_PHOTOS');
  const photos = value.map(photo => {
    if (!photo || typeof photo.id !== 'string' || !/^[\w-]{1,80}$/.test(photo.id)
      || typeof photo.name !== 'string' || !photo.name.trim() || photo.name.length > 120
      || typeof photo.dataUrl !== 'string' || photo.dataUrl.length > Math.ceil(maxModulePhotoBytes / 3) * 4 + 32) throw new Error('INVALID_MODULE_PHOTOS');
    const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(photo.dataUrl);
    if (!match || match[2].length % 4 !== 0) throw new Error('INVALID_MODULE_PHOTOS');
    let bytes;
    try { bytes = atob(match[2]); } catch { throw new Error('INVALID_MODULE_PHOTOS'); }
    if (!bytes.length || bytes.length > maxModulePhotoBytes) throw new Error('INVALID_MODULE_PHOTOS');
    const signature = match[1] === 'jpeg' ? bytes.startsWith('\xff\xd8\xff') && bytes.endsWith('\xff\xd9')
      : match[1] === 'png' ? bytes.startsWith('\x89PNG\r\n\x1a\n')
        : bytes.startsWith('RIFF') && bytes.slice(8,12) === 'WEBP';
    if (!signature) throw new Error('INVALID_MODULE_PHOTOS');
    return {id:photo.id, name:photo.name.trim(), dataUrl:photo.dataUrl};
  });
  if (new Set(photos.map(photo => photo.id)).size !== photos.length) throw new Error('INVALID_MODULE_PHOTOS');
  return photos;
}

export async function prepareModulePhoto(file) {
  if (!file || !['image/jpeg','image/png','image/webp'].includes(file.type)) throw new Error('MODULE_PHOTO_TYPE');
  if (!file.size || file.size > 15 * 1024 * 1024) throw new Error('MODULE_PHOTO_SIZE');
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('MODULE_PHOTO_READ'));
    reader.readAsDataURL(file);
  });
  const image = await new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('MODULE_PHOTO_READ'));
    image.src = dataUrl;
  });
  let scale = Math.min(1, 1280 / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) throw new Error('MODULE_PHOTO_READ');
  for (let attempt = 0; attempt < 3; attempt++) {
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    context.fillStyle = '#ffffff';
    context.fillRect(0,0,canvas.width,canvas.height);
    context.drawImage(image,0,0,canvas.width,canvas.height);
    for (const quality of [.84,.7,.55,.4]) {
      const compressed = canvas.toDataURL('image/jpeg',quality);
      if (compressed.length <= Math.floor(maxModulePhotoBytes * 4 / 3)) {
        return validateModulePhotos([{id:crypto.randomUUID(), name:(file.name || 'photo').slice(0,120), dataUrl:compressed}])[0];
      }
    }
    scale *= .7;
  }
  throw new Error('MODULE_PHOTO_SIZE');
}
