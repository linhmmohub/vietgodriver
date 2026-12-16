/**
 * Nén ảnh chứng từ ngay trên máy (không dùng Firebase Storage):
 * cạnh dài tối đa 1280px, JPEG; giảm dần chất lượng/kích thước tới khi ≤ ~300KB.
 * Trả về data URL. Ảnh sau nén vẫn > 900KB thì báo lỗi.
 */
export const PROOF_MAX_BYTES = 900 * 1024;
const TARGET = 300 * 1024;

const bytesOf = (dataUrl: string) => Math.ceil((dataUrl.length - dataUrl.indexOf(',') - 1) * 3 / 4);

async function load(file: File): Promise<HTMLImageElement | ImageBitmap> {
  if ('createImageBitmap' in window) {
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions); } catch { /* thử cách khác */ }
  }
  return await new Promise((ok, fail) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => fail(new Error('Không đọc được ảnh. Chọn ảnh JPG hoặc PNG.'));
    img.src = URL.createObjectURL(file);
  });
}

export async function compressImage(file: File): Promise<{ dataUrl: string; bytes: number }> {
  if (!file.type.startsWith('image/')) throw new Error('Chỉ nhận file ảnh.');
  const img = await load(file);
  const w0 = 'naturalWidth' in img ? img.naturalWidth : img.width;
  const h0 = 'naturalHeight' in img ? img.naturalHeight : img.height;
  let maxSide = 1280;
  let quality = 0.7;
  let out = '';
  for (let i = 0; i < 8; i++) {
    const scale = Math.min(1, maxSide / Math.max(w0, h0));
    const w = Math.max(1, Math.round(w0 * scale)), h = Math.max(1, Math.round(h0 * scale));
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img as CanvasImageSource, 0, 0, w, h);
    out = c.toDataURL('image/jpeg', quality);
    if (bytesOf(out) <= TARGET) break;
    if (quality > 0.45) quality -= 0.1; else maxSide = Math.round(maxSide * 0.8);
  }
  const bytes = bytesOf(out);
  if (bytes > PROOF_MAX_BYTES) throw new Error('Ảnh quá lớn sau khi nén (trên 900KB). Chụp lại hoặc cắt bớt ảnh.');
  return { dataUrl: out, bytes };
}
