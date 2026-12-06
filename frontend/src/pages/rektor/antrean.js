/** Batas pengajuan dianggap "lama" menunggu tanda tangan */
export const BATAS_HARI = 3;

const HARI_MS = 86400000;
export const usiaHari = (s, now) => (s.menungguRektorSejak ? Math.max(0, (now - Date.parse(s.menungguRektorSejak)) / HARI_MS) : 0);

export const labelUsia = h => (h < 1 ? `${Math.max(1, Math.round(h * 24))} jam` : `${Math.floor(h)} hari`);
