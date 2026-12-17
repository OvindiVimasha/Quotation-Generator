/**
 * Shrinks a photo to a small logo ON THE PHONE, so a 4 MB camera picture
 * never travels to the server. Result: a PNG (keeps transparency) up to
 * 256 px, or a JPEG if the PNG would be large. Always under ~150 KB.
 */
const MAX_SIDE = 256;
const MAX_CHARS = 150_000; // server accepts up to 200_000

export async function fileToLogo(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * scale));
  const h = Math.max(1, Math.round(bmp.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas');
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close();

  let url = canvas.toDataURL('image/png');
  if (url.length > MAX_CHARS) {
    // JPEG has no transparency: paint white behind it first.
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    url = canvas.toDataURL('image/jpeg', 0.8);
  }
  if (url.length > MAX_CHARS) throw new Error('too_big');
  return url;
}
