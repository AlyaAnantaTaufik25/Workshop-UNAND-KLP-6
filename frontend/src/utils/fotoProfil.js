/**
 * Siapkan foto profil sebelum diunggah: cek tipe & ukuran, potong persegi di tengah,
 * perkecil ke 512×512, lalu ubah ke JPEG (±50–150 KB) agar unggahan cepat.
 */
export const FOTO_TIPE = ['image/png', 'image/jpeg', 'image/webp'];
export const FOTO_MAKS_MB = 10;
const SISI = 512;

function muatGambar(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Berkas gambar tidak dapat dibaca.')); };
    img.src = url;
  });
}

/** @returns {Promise<string>} data URL JPEG persegi */
export async function siapkanFotoProfil(file) {
  if (!file) throw new Error('Pilih berkas foto terlebih dahulu.');
  if (!FOTO_TIPE.includes(file.type)) throw new Error('Format foto harus PNG, JPG, atau WebP.');
  if (file.size > FOTO_MAKS_MB * 1024 * 1024) throw new Error(`Ukuran foto maksimal ${FOTO_MAKS_MB} MB.`);
  const img = await muatGambar(file);
  const sisi = Math.min(img.naturalWidth, img.naturalHeight);
  if (sisi < 64) throw new Error('Foto terlalu kecil (minimal 64×64 piksel).');
  const canvas = document.createElement('canvas');
  canvas.width = SISI;
  canvas.height = SISI;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, SISI, SISI);
  ctx.imageSmoothingQuality = 'high';
  const sx = (img.naturalWidth - sisi) / 2;
  const sy = (img.naturalHeight - sisi) / 2;
  ctx.drawImage(img, sx, sy, sisi, sisi, 0, 0, SISI, SISI);
  return canvas.toDataURL('image/jpeg', 0.88);
}
