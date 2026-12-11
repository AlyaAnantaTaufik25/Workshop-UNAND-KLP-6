/**
 * Jadwal pemakaian ruangan & deteksi bentrok.
 *
 * Satu kegiatan OFFLINE yang memakai ruangan (location_id) memesan ruangan itu pada setiap sesinya
 * (tanggal + jam per sesi, lihat jadwalSesi). Dua kegiatan bentrok bila memakai ruangan yang sama
 * pada tanggal yang sama dan rentang jamnya beririsan. Sesi tanpa jam dianggap sehari penuh.
 * Kegiatan yang dibatalkan / ditolak tidak lagi memesan ruangan.
 */
const { pool } = require('../config/database');
const storage = require('./storage.service');
const { jadwalSesi, toISODate, formatTanggal } = require('../utils/format.util');

const STATUS_TIDAK_MEMESAN = ['dibatalkan', 'ditolak'];

const menit = (hhmm, cadangan) => {
  const m = /^(\d{2}):(\d{2})/.exec(String(hhmm || ''));
  return m ? Number(m[1]) * 60 + Number(m[2]) : cadangan;
};
const rentang = (s) => [menit(s.mulai, 0), menit(s.selesai, 24 * 60)];
const beririsan = (a, b) => {
  const [a1, a2] = rentang(a);
  const [b1, b2] = rentang(b);
  return a1 < b2 && b1 < a2;
};
const jamLabel = (s) => (s.mulai || s.selesai ? `${(s.mulai || '00:00').replace(':', '.')}–${(s.selesai || '23:59').replace(':', '.')}` : 'sehari penuh');

/**
 * Pemakaian ruangan (per sesi) dalam rentang tanggal.
 * @returns [{ workshopId, slug, nama, status, penyelenggara, locationId, gedung, ruangan, tanggal, mulai, selesai, judul, ke, jumlahSesi }]
 */
async function pemakaianRuangan({ locationId = null, dari, sampai, kecualiId = null } = {}) {
  const where = ['w.location_id IS NOT NULL', "w.mode = 'offline'", `w.status NOT IN (${STATUS_TIDAK_MEMESAN.map(() => '?').join(',')})`];
  const params = [...STATUS_TIDAK_MEMESAN];
  if (locationId) { where.push('w.location_id = ?'); params.push(locationId); }
  if (dari) { where.push('w.tanggal_selesai >= ?'); params.push(dari); }
  if (sampai) { where.push('w.tanggal_mulai <= ?'); params.push(sampai); }
  if (kecualiId) { where.push('w.id <> ?'); params.push(kecualiId); }
  const [rows] = await pool.query(
    `SELECT w.id, w.slug, w.nama, w.status, w.mode, w.jenis, w.penyelenggara, w.partner_id, w.partner2_id, w.location_id, w.tanggal_mulai, w.tanggal_selesai, w.tanggal_list,
            w.jadwal_sesi, w.waktu_mulai, w.waktu_selesai, w.poster, w.pemateri, w.kuota, w.tema,
            (SELECT COUNT(*) FROM registrations r WHERE r.workshop_id = w.id AND r.status IN ('terdaftar', 'selesai')) AS terdaftar,
            l.gedung, l.ruangan, p.nama AS partner_nama
     FROM workshops w JOIN locations l ON l.id = w.location_id LEFT JOIN partners p ON p.id = w.partner_id
     WHERE ${where.join(' AND ')} ORDER BY w.tanggal_mulai, w.waktu_mulai`,
    params
  );
  const out = [];
  for (const w of rows) {
    const sesi = jadwalSesi(w);
    for (const s of sesi) {
      if ((dari && s.tanggal < dari) || (sampai && s.tanggal > sampai)) continue;
      out.push({
        workshopId: w.id, slug: w.slug, nama: w.nama, status: w.status, mode: w.mode, jenis: w.jenis,
        penyelenggara: w.partner_nama || w.penyelenggara, partnerIds: [w.partner_id, w.partner2_id].filter(Boolean), locationId: w.location_id, gedung: w.gedung, ruangan: w.ruangan,
        tanggal: s.tanggal, mulai: s.mulai, selesai: s.selesai, judul: s.judul, ke: s.ke, jumlahSesi: sesi.length,
        poster: w.poster ? storage.publicUrl(w.poster) : null,
        pemateri: w.pemateri ? String(w.pemateri).split(/\s*;\s*/).filter(Boolean).join(', ') : null,
        tema: w.tema || null,
        kuota: w.kuota == null ? null : Number(w.kuota),
        terdaftar: Number(w.terdaftar || 0),
        tanggalMulai: toISODate(w.tanggal_mulai), tanggalSelesai: toISODate(w.tanggal_selesai),
      });
    }
  }
  // Tandai sesi yang beririsan dengan kegiatan lain di ruangan & tanggal yang sama (data lama sebelum validasi)
  for (const x of out) {
    x.bentrok = out.some((y) => y !== x && y.workshopId !== x.workshopId && y.locationId === x.locationId && y.tanggal === x.tanggal && beririsan(x, y));
  }
  return out.sort((a, b) => a.tanggal.localeCompare(b.tanggal) || String(a.mulai || '').localeCompare(String(b.mulai || '')));
}

/**
 * Sesi kegiatan [row] yang bentrok dengan pemakaian ruangan oleh kegiatan lain.
 * row = baris workshops (gabungan data lama + perubahan). Mengembalikan [] bila tidak bentrok
 * atau kegiatan tidak memakai ruangan (online / lokasi teks bebas / dibatalkan).
 */
async function cariBentrok(row, kecualiId = null) {
  if (!row || row.mode === 'online' || !row.location_id || STATUS_TIDAK_MEMESAN.includes(row.status)) return [];
  const sesi = jadwalSesi(row);
  if (!sesi.length) return [];
  const lain = await pemakaianRuangan({
    locationId: row.location_id, dari: sesi[0].tanggal, sampai: sesi[sesi.length - 1].tanggal, kecualiId,
  });
  const bentrok = [];
  for (const s of sesi) {
    for (const b of lain) {
      if (b.tanggal === s.tanggal && beririsan(s, b)) bentrok.push({ sesi: s, dengan: b });
    }
  }
  return bentrok;
}

/** Pesan galat yang jelas untuk pengguna (bentrok pertama + jumlah lainnya) */
function pesanBentrok(bentrok) {
  const [x] = bentrok;
  const sisa = bentrok.length - 1;
  return `Ruangan ${x.dengan.ruangan}, ${x.dengan.gedung} sudah dipakai kegiatan "${x.dengan.nama}" pada ${formatTanggal(x.sesi.tanggal)} pukul ${jamLabel(x.dengan)} WIB`
    + ` (bentrok dengan sesi ${jamLabel(x.sesi)}).${sisa > 0 ? ` Ada ${sisa} sesi lain yang juga bentrok.` : ''} Pilih ruangan atau jam lain.`;
}

const ringkasBentrok = (bentrok) => bentrok.map((b) => ({
  tanggal: b.sesi.tanggal, sesi: jamLabel(b.sesi), kegiatan: b.dengan.nama, slug: b.dengan.slug, jam: jamLabel(b.dengan),
  ruangan: `${b.dengan.ruangan}, ${b.dengan.gedung}`,
}));

/**
 * Kalender kegiatan (semua mode) dalam rentang tanggal — dipakai Humas & Mitra sebelum menjadwalkan kegiatan.
 * Setiap sesi membawa lokasi (gedung/ruangan, teks bebas, atau Online) dan tanda `bentrok`
 * (ruangan sama, tanggal sama, jam beririsan dengan kegiatan lain).
 * Mitra: kegiatan instansi lain yang belum dipublikasikan disamarkan (hanya terlihat ruangannya terpakai).
 */
async function kalenderKegiatan({ dari, sampai, user } = {}) {
  const { isPartnerOf, STATUS_BELUM_PUBLIK } = require('../utils/partner.util');
  const [rows] = await pool.query(
    `SELECT w.id, w.slug, w.nama, w.status, w.mode, w.jenis, w.penyelenggara, w.partner_id, w.partner2_id, w.location_id, w.tempat,
            w.tanggal_mulai, w.tanggal_selesai, w.tanggal_list, w.jadwal_sesi, w.waktu_mulai, w.waktu_selesai,
            w.poster, w.pemateri, w.kuota, w.tema,
            (SELECT COUNT(*) FROM registrations r WHERE r.workshop_id = w.id AND r.status IN ('terdaftar', 'selesai')) AS terdaftar,
            l.gedung, l.ruangan, p.nama AS partner_nama
       FROM workshops w LEFT JOIN locations l ON l.id = w.location_id LEFT JOIN partners p ON p.id = w.partner_id
      WHERE w.status NOT IN (?) AND w.tanggal_selesai >= ? AND w.tanggal_mulai <= ?
      ORDER BY w.tanggal_mulai, w.waktu_mulai`,
    [STATUS_TIDAK_MEMESAN, dari, sampai]
  );
  const out = [];
  for (const w of rows) {
    const milik = user?.role !== 'mitra' || isPartnerOf(w, user.partnerId);
    // Mitra hanya melihat data kegiatannya sendiri: kegiatan instansi lain disamarkan (ruangan terpakai saja),
    // kegiatan online instansi lain tidak ditampilkan
    if (!milik && w.mode === 'online') continue;
    const samar = !milik;
    const sesi = jadwalSesi(w);
    for (const s of sesi) {
      if (s.tanggal < dari || s.tanggal > sampai) continue;
      out.push({
        workshopId: samar ? null : w.id, slug: samar ? null : w.slug,
        nama: samar ? (STATUS_BELUM_PUBLIK.includes(w.status) ? 'Kegiatan lain (belum dipublikasikan)' : 'Ruangan terpakai (kegiatan lain)') : w.nama,
        jenis: samar ? null : w.jenis, status: w.status, // status asli (sama dengan data Humas)
        penyelenggara: samar ? null : (w.partner_nama || w.penyelenggara), milik,
        mode: w.mode, locationId: w.mode === 'offline' ? w.location_id : null,
        gedung: w.mode === 'offline' ? w.gedung || null : null, ruangan: w.mode === 'offline' ? w.ruangan || null : null,
        tempat: w.mode === 'offline' && !w.gedung ? w.tempat || null : null,
        tanggal: s.tanggal, mulai: s.mulai, selesai: s.selesai, judul: samar ? null : s.judul, ke: s.ke, jumlahSesi: sesi.length,
        // Info kartu hover kalender (tidak dikirim untuk kegiatan instansi lain yang disamarkan)
        ...(samar ? {} : {
          poster: w.poster ? storage.publicUrl(w.poster) : null,
          pemateri: w.pemateri ? String(w.pemateri).split(/\s*;\s*/).filter(Boolean).join(', ') : null,
          tema: w.tema || null,
          kuota: w.kuota == null ? null : Number(w.kuota),
          terdaftar: Number(w.terdaftar || 0),
          tanggalMulai: toISODate(w.tanggal_mulai), tanggalSelesai: toISODate(w.tanggal_selesai),
        }),
      });
    }
  }
  for (const x of out) {
    x.bentrok = !!x.locationId && out.some((y) => y !== x && y.locationId === x.locationId && y.tanggal === x.tanggal
      && (y.workshopId !== x.workshopId || x.workshopId === null) && beririsan(x, y));
  }
  return out.sort((a, b) => a.tanggal.localeCompare(b.tanggal) || String(a.mulai || '').localeCompare(String(b.mulai || '')));
}

module.exports = { pemakaianRuangan, cariBentrok, pesanBentrok, ringkasBentrok, kalenderKegiatan, toISODate };
