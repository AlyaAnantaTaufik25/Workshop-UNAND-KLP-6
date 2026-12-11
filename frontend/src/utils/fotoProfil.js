/**
 * Siapkan foto profil sebelum diunggah: cek tipe & ukuran, lalu pengguna menggeser/memperbesar/
 * memutar/mencerminkan foto di area lingkaran; hasil dipotong persegi 512×512 JPEG (±50–150 KB).
 */
export const FOTO_TIPE = ['image/png', 'image/jpeg', 'image/webp'];
export const FOTO_MAKS_MB = 10;
const SISI = 512;
/** Sisi terpanjang gambar kerja (cukup tajam untuk zoom, tetap ringan di HP) */
const KERJA_MAKS = 2048;

/** Ukuran asli sumber gambar (HTMLImageElement atau canvas) */
export function ukuran(src) {
  return { w: src.naturalWidth || src.width, h: src.naturalHeight || src.height };
}

/** Muat gambar dari berkas (File) atau URL foto yang sudah tersimpan */
export function muatGambar(sumber) {
  return new Promise((resolve, reject) => {
    const berkas = typeof sumber !== 'string';
    const url = berkas ? URL.createObjectURL(sumber) : sumber;
    const img = new Image();
    if (!berkas) img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => { if (berkas) URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { if (berkas) URL.revokeObjectURL(url); reject(new Error('Berkas gambar tidak dapat dibaca.')); };
    img.src = url;
  });
}

/** Validasi berkas foto lalu muat sebagai gambar */
export async function bacaFotoProfil(file) {
  if (!file) throw new Error('Pilih berkas foto terlebih dahulu.');
  if (!FOTO_TIPE.includes(file.type)) throw new Error('Format foto harus PNG, JPG, atau WebP.');
  if (file.size > FOTO_MAKS_MB * 1024 * 1024) throw new Error(`Ukuran foto maksimal ${FOTO_MAKS_MB} MB.`);
  const img = await muatGambar(file);
  if (Math.min(img.naturalWidth, img.naturalHeight) < 64) throw new Error('Foto terlalu kecil (minimal 64×64 piksel).');
  return img;
}

/**
 * Gambar kerja baru dari sumber: diputar (derajat kelipatan 90) dan/atau dicerminkan,
 * sekaligus diperkecil ke sisi maks. 2048 px agar pergeseran tetap mulus di HP.
 * @returns {HTMLCanvasElement}
 */
export function ubahGambar(src, { putar = 0, cermin = false } = {}) {
  const { w, h } = ukuran(src);
  const k = Math.min(1, KERJA_MAKS / Math.max(w, h));
  const sw = Math.round(w * k);
  const sh = Math.round(h * k);
  const tegak = putar % 180 !== 0;
  const canvas = document.createElement('canvas');
  canvas.width = tegak ? sh : sw;
  canvas.height = tegak ? sw : sh;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((putar * Math.PI) / 180);
  if (cermin) ctx.scale(-1, 1);
  ctx.drawImage(src, -sw / 2, -sh / 2, sw, sh);
  return canvas;
}

/** Skala tampilan: foto menutupi area (cover) lalu dikali zoom */
export function skalaTampil(img, view, zoom) {
  const { w, h } = ukuran(img);
  return (view / Math.min(w, h)) * zoom;
}

/**
 * Batasi geseran: foto bebas digeser ke segala arah (kanan-kiri & atas-bawah) — minimal
 * seperempat lebar lingkaran meski foto pas/lebih kecil; area kosong diisi putih saat disimpan.
 */
export function batasiGeser(img, view, zoom, { x, y }) {
  const { w, h } = ukuran(img);
  const s = skalaTampil(img, view, zoom);
  const bebas = view / 4;
  const mx = Math.max(bebas, Math.abs(w * s - view) / 2);
  const my = Math.max(bebas, Math.abs(h * s - view) / 2);
  return { x: Math.min(mx, Math.max(-mx, x)), y: Math.min(my, Math.max(-my, y)) };
}

/**
 * Potong sesuai posisi di editor.
 * @param {HTMLImageElement|HTMLCanvasElement} img
 * @param {{ view: number, zoom: number, x: number, y: number }} posisi — x/y = geseran (px tampilan) dari tengah
 * @returns {string} data URL JPEG persegi
 */
export function potongFotoProfil(img, { view, zoom, x, y }) {
  const { w, h } = ukuran(img);
  const s = skalaTampil(img, view, zoom);
  const sisiSumber = view / s;
  const sx = (w * s / 2 - view / 2 - x) / s;
  const sy = (h * s / 2 - view / 2 - y) / s;
  const canvas = document.createElement('canvas');
  canvas.width = SISI;
  canvas.height = SISI;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, SISI, SISI);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, sisiSumber, sisiSumber, 0, 0, SISI, SISI);
  return canvas.toDataURL('image/jpeg', 0.88);
}

/** Kompatibilitas: potong persegi di tengah tanpa editor */
export async function siapkanFotoProfil(file) {
  const img = await bacaFotoProfil(file);
  return potongFotoProfil(img, { view: 200, zoom: 1, x: 0, y: 0 });
}
