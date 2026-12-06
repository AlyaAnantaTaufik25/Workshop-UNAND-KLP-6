/**
 * Potong area kosong (transparan / putih) di sekeliling coretan tanda tangan, sehingga
 * ukuran & posisi tanda tangan di sertifikat mengikuti goresannya — bukan seluruh kanvas.
 * @returns {Promise<string|null>} data URL PNG hasil potongan, atau null bila kanvas kosong
 */
export async function potongTtd(dataUrl, pad = 8) {
  if (!dataUrl) return null;
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = dataUrl; });
  const w = img.naturalWidth; const h = img.naturalHeight;
  if (!w || !h) return null;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  const px = ctx.getImageData(0, 0, w, h).data;
  let x0 = w; let y0 = h; let x1 = -1; let y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const isi = px[i + 3] > 16 && !(px[i] > 245 && px[i + 1] > 245 && px[i + 2] > 245);
      if (isi) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
  }
  if (x1 < 0) return null;
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad);
  x1 = Math.min(w - 1, x1 + pad); y1 = Math.min(h - 1, y1 + pad);
  const o = document.createElement('canvas'); o.width = x1 - x0 + 1; o.height = y1 - y0 + 1;
  o.getContext('2d').drawImage(c, x0, y0, o.width, o.height, 0, 0, o.width, o.height);
  return o.toDataURL('image/png');
}

/** Posisi bawaan TTD & stempel di slot 190×100 (sama dengan backend normalizePosisiTtd) */
export const POSISI_TTD_DEFAULT = { ttd: { x: 95, y: 40, s: 1 }, stempel: { x: 55, y: 45, s: 1 } };
