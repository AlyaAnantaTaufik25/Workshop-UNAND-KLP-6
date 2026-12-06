/**
 * Menyiapkan gambar untuk tanda tangan elektronik (stempel / gambar tanda tangan):
 * format apa pun yang bisa dibuka browser (JPG, PNG, WebP, HEIC di Safari, dll.) diubah ke PNG,
 * diperkecil, dan latar putih/terang hasil foto atau scan dibuat transparan agar menyatu dengan
 * sertifikat seperti cap basah. Server & PDF hanya menerima PNG/JPG, jadi hasilnya selalu PNG.
 */

const MAKS_MASUKAN = 15 * 1024 * 1024; // 15 MB berkas asli

function bacaGambar(file) {
  return new Promise((resolve, reject) => {
    if (!file) return reject(new Error('Pilih berkas gambar terlebih dahulu.'));
    if (file.type && !file.type.startsWith('image/')) return reject(new Error('Berkas harus berupa gambar (PNG atau JPG).'));
    if (file.size > MAKS_MASUKAN) return reject(new Error('Ukuran gambar maksimal 15 MB.'));
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Gambar tidak dapat dibaca. Gunakan berkas PNG atau JPG.')); };
    img.src = url;
  });
}

/**
 * @param file           File dari <input type="file">
 * @param maks           sisi terpanjang hasil (piksel)
 * @param hapusLatar     jadikan piksel putih/terang transparan
 * @returns data URL PNG
 */
export async function siapkanGambar(file, { maks = 600, hapusLatar = true } = {}) {
  const img = await bacaGambar(file);
  const skala = Math.min(1, maks / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * skala));
  const h = Math.max(1, Math.round(img.naturalHeight * skala));
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0, w, h);
  if (hapusLatar) {
    const data = ctx.getImageData(0, 0, w, h);
    const px = data.data;
    for (let i = 0; i < px.length; i += 4) {
      const terang = (px[i] + px[i + 1] + px[i + 2]) / 3;
      const jenuh = Math.max(px[i], px[i + 1], px[i + 2]) - Math.min(px[i], px[i + 1], px[i + 2]);
      // Latar kertas: sangat terang & hampir tak berwarna → transparan; tepi dihaluskan
      if (jenuh < 40 && terang > 235) px[i + 3] = 0;
      else if (jenuh < 40 && terang > 205) px[i + 3] = Math.min(px[i + 3], Math.round(((235 - terang) / 30) * 255));
    }
    ctx.putImageData(data, 0, 0);
  }
  return canvas.toDataURL('image/png');
}

export const siapkanStempel = file => siapkanGambar(file, { maks: 600, hapusLatar: true });
export const siapkanGambarTandaTangan = file => siapkanGambar(file, { maks: 900, hapusLatar: true });
