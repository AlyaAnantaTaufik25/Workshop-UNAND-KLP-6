const storage = require('../../services/storage.service');
const { syaratKehadiran } = require('../../utils/kehadiran.util');
/**
 * Serializer kegiatan workshop.
 * Menghasilkan satu objek "superset" berisi nama field yang dipakai
 * seluruh portal frontend (humas, sekretariat, rektor, mitra, peserta).
 */
const {
  attendanceSessionDate, attendanceOpenWindow, jadwalSesi, workshopDays, cancelDeadline, onlineProofWindow, formatRentang, formatTanggal, formatTanggalJam, formatWaktuPresensi, hhmm, initials, toISODate, toISOStringWIB,
} = require('../../utils/format.util');

const REG_STATE = { 'belum-dibuka': 'not-open', dibuka: 'open', 'segera-ditutup': 'open', ditutup: 'closed' };
const ATT_STATE = { 'belum-dibuka': 'not-open', dibuka: 'open', ditutup: 'closed' };
const SERT_LABEL = { draf: 'Belum Diajukan', 'ditolak-sekretariat': 'Ditolak Sekretariat', 'menunggu-mitra': 'Menunggu Mitra', 'menunggu-sekretariat': 'Diperiksa Sekretariat', 'siap-dikirim': 'Siap Dikirim', 'menunggu-rektor': 'Menunggu Rektor', diterbitkan: 'Diterbitkan' };

/** Daftar tanggal pelaksanaan tidak berurutan (kolom JSON) */
function parseTanggalList(v) {
  if (!v) return [];
  try { const a = typeof v === 'string' ? JSON.parse(v) : v; return Array.isArray(a) ? a.map(String).sort() : []; } catch { return []; }
}
/** "3, 5 & 10 Juni 2026" — dikelompokkan per bulan */
function formatDaftarTanggal(list) {
  const groups = [];
  list.forEach((d) => {
    const [day, ...rest] = formatTanggal(d).split(' ');
    const key = rest.join(' ');
    const g = groups.find((x) => x.key === key);
    if (g) g.days.push(day); else groups.push({ key, days: [day] });
  });
  return groups.map((g) => `${g.days.length > 1 ? `${g.days.slice(0, -1).join(', ')} & ${g.days[g.days.length - 1]}` : g.days[0]} ${g.key}`).join('; ');
}

function sudahDimulai(row, mulai, selesai, waktuMulai) {
  if (['berlangsung', 'selesai', 'dibatalkan'].includes(row.status)) return true;
  const days = workshopDays(mulai, selesai, row.tanggal_list);
  return days.length > 0 && Date.now() >= Date.parse(`${days[0]}T${waktuMulai || '00:00'}:00+07:00`);
}

function jadwalBerakhir(row, mulai, selesai, waktuSelesai) {
  if (['selesai', 'dibatalkan'].includes(row.status)) return true;
  const days = workshopDays(mulai, selesai, row.tanggal_list);
  if (!days.length) return false;
  return Date.now() >= Date.parse(`${days[days.length - 1]}T${waktuSelesai || '23:59'}:00+07:00`);
}

function locationLabel(row, sep = ' · ') {
  if (row.mode === 'online') return 'Online';
  if (row.gedung) return `${row.gedung}${sep}${row.ruangan}`;
  return row.tempat || '-';
}

/** Validasi lokasi presensi dilewati: kegiatan dalam mode uji, atau MODE_UJI_LOKASI=true di .env */
const modeUjiLokasi = (row) => process.env.MODE_UJI_LOKASI === 'true' || Boolean(Number(row.abaikan_lokasi || 0));

function serializeWorkshop(row) {
  const n = (v) => Number(v || 0);
  const pendaftar = n(row.pendaftar);
  const hadir = n(row.hadir);
  const pending = n(row.pending);
  const ditolak = n(row.ditolak);
  const kuota = row.kuota === null || row.kuota === undefined ? null : Number(row.kuota);
  const remaining = kuota === null ? 9999 : Math.max(0, kuota - pendaftar);
  const mulai = toISODate(row.tanggal_mulai);
  const selesai = toISODate(row.tanggal_selesai);
  const tanggalList = parseTanggalList(row.tanggal_list);
  const tanggal = tanggalList.length ? formatDaftarTanggal(tanggalList) : formatRentang(mulai, selesai);
  const waktuMulai = hhmm(row.waktu_mulai);
  const waktuSelesai = hhmm(row.waktu_selesai);
  const lokasi = locationLabel(row);
  const fullPlace = row.mode === 'online'
    ? (row.tempat || 'Online melalui Zoom Meeting')
    : row.gedung ? `${row.ruangan}, ${row.gedung}${row.lokasi_alamat ? `, ${row.lokasi_alamat}` : ''}` : (row.tempat || '-');
  // Penyelenggara: nama mitra (1 atau 2) atau teks penyelenggara (UNAND)
  const namaMitra = [row.partner_nama, row.partner2_nama].filter(Boolean);
  const penyelenggara = namaMitra.length ? namaMitra.join(' & ') : row.penyelenggara;
  const pemateriList = (row.pemateri || '').split(/\s*;\s*/).filter(Boolean);
  const quotaText = kuota === null
    ? 'Kuota tidak terbatas'
    : remaining > 0 ? `${remaining} kursi tersisa` : 'Kuota penuh';

  return {
    id: row.id,
    slug: row.slug,
    nama: row.nama,
    title: row.nama,
    jenis: row.jenis,
    kind: row.jenis,
    mode: row.mode,
    jenisPelaksanaan: row.mode === 'online' ? 'Online' : 'Offline',
    tema: row.tema || '',
    theme: row.tema || '',

    // Jadwal
    tanggal,
    date: tanggal,
    tanggalMulai: mulai,
    tanggalSelesai: selesai,
    tanggalList,
    jadwalMode: tanggalList.length ? 'terpisah' : 'rentang',
    meetingUrl: row.meeting_url || '',
    isoDate: mulai,
    isoTanggal: mulai,
    waktuMulai,
    waktuSelesai,
    waktu: waktuMulai ? `${waktuMulai}–${waktuSelesai} WIB` : '',
    time: waktuMulai ? `${waktuMulai.replace(':', '.')} - ${(waktuSelesai || '').replace(':', '.')} WIB` : '',
    // Pendaftaran tidak bisa dibatalkan peserta setelah waktu ini (H-24 jam)
    batasPembatalan: cancelDeadline(row)?.toISOString() || null,
    pembukaan: toISODate(row.pembukaan),
    penutupan: toISODate(row.penutupan),
    periodePendaftaran: row.pembukaan ? `${formatTanggal(row.pembukaan)} – ${formatTanggal(row.penutupan)}` : '-',
    deadline: formatTanggal(row.penutupan),
    opens: formatTanggal(row.pembukaan),

    // Penyelenggara
    penyelenggara,
    partner: penyelenggara,
    mitra: penyelenggara,
    partnerId: row.partner_id,
    partner2Id: row.partner2_id || null,
    sumber: row.sumber,
    // Kegiatan bermitra dikelola mitra (edit detail, presensi, sertifikat); Humas memantau & menyetujui
    dikelolaMitra: !!row.partner_id,
    mitraList: [
      row.partner_id ? { id: row.partner_id, nama: row.partner_nama || '', jenis: row.partner_jenis || '', slot: 1, setujuAt: row.setuju_mitra1_at ? formatTanggalJam(row.setuju_mitra1_at, ' WIB') : null } : null,
      row.partner2_id ? { id: row.partner2_id, nama: row.partner2_nama || '', jenis: row.partner2_jenis || '', slot: 2, setujuAt: row.setuju_mitra2_at ? formatTanggalJam(row.setuju_mitra2_at, ' WIB') : null } : null,
    ].filter(Boolean),
    diajukanHumasAt: row.diajukan_humas_at ? formatTanggalJam(row.diajukan_humas_at, ' WIB') : null,
    catatanRevisi: row.catatan_revisi || '',
    ditolakAt: row.ditolak_at ? formatTanggalJam(row.ditolak_at, ' WIB') : null,
    diarsipkan: !!row.diarsipkan_at,
    diarsipkanAt: row.diarsipkan_at ? formatTanggalJam(row.diarsipkan_at, ' WIB') : null,

    // Lokasi
    locationId: row.location_id,
    gedung: row.gedung || '',
    ruangan: row.ruangan || '',
    lokasi,
    lokasiStrip: locationLabel(row, ' - '),
    place: row.mode === 'online' ? 'Zoom Meeting' : (row.gedung || row.tempat || '-'),
    shortPlace: row.mode === 'online' ? 'Zoom Meeting' : (row.gedung || row.tempat || '-'),
    fullPlace,
    latitude: row.latitude !== null && row.latitude !== undefined ? Number(row.latitude) : null,
    longitude: row.longitude !== null && row.longitude !== undefined ? Number(row.longitude) : null,
    radius: row.radius ? Number(row.radius) : null,
    meetingUrl: row.meeting_url || null,
    // Kegiatan online yang belum selesai/batal tetapi link pertemuannya masih kosong (ditandai di daftar kegiatan)
    linkBelumDiisi: row.mode === 'online' && !String(row.meeting_url || '').trim() && !['selesai', 'dibatalkan'].includes(row.status),
    sisaHariMulai: mulai ? Math.round((Date.parse(`${mulai}T00:00:00Z`) - Date.parse(`${new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10)}T00:00:00Z`)) / 86400000) : null,

    // Kuota & statistik
    kuota,
    capacity: kuota,
    pendaftar,
    hadir,
    menungguVerifikasi: pending,
    ditolak,
    belumAbsen: Math.max(0, pendaftar - hadir - pending - ditolak),
    remaining,
    quota: quotaText,

    // Status
    status: row.status,
    statusPublish: ['draft', 'diajukan', 'ditolak'].includes(row.status) ? row.status : 'publik',
    statusPendaftaran: row.status_pendaftaran,
    statusPresensi: row.status_presensi,
    // Pendaftaran berakhir otomatis saat kegiatan dimulai (jam mulai sesi pertama)
    registrationState: sudahDimulai(row, mulai, selesai, waktuMulai) ? 'closed' : (REG_STATE[row.status_pendaftaran] || 'open'),
    attendanceState: ATT_STATE[row.status_presensi] || 'not-open',
    // Tanggal sesi presensi yang dicatat server bila peserta presensi sekarang
    // (sama dengan AttendanceService.sessionDate): hari ini bila dalam rentang kegiatan, selain itu tanggal mulai
    attendanceDate: attendanceSessionDate(mulai, selesai, row.tanggal_list),
    // Multi-sesi: jadwal tiap sesi (jam & judul bisa berbeda per hari) + syarat sertifikat
    jadwalSesi: jadwalSesi(row),
    jumlahSesi: jadwalSesi(row).length,
    // Pertanyaan tambahan form pendaftaran (tipe: teks|paragraf|pilihan|centang|ya-tidak|angka|berkas)
    formPendaftaran: (() => { try { const f = typeof row.form_pendaftaran === 'string' ? JSON.parse(row.form_pendaftaran) : row.form_pendaftaran; return Array.isArray(f) ? f : []; } catch { return []; } })(),
    // Mode uji presensi (per kegiatan, atau seluruh sistem lewat env MODE_UJI_LOKASI=true)
    abaikanLokasi: modeUjiLokasi(row),
    // Kegiatan online selesai → peserta dapat mengunggah bukti kehadiran (lihat onlineProofWindow)
    buktiOnline: onlineProofWindow(row),
    // Jam selesai sesi terakhir sudah lewat → absensi tidak dapat dibuka lagi
    jadwalBerakhir: jadwalBerakhir(row, mulai, selesai, waktuSelesai),
    // Humas hanya dapat membuka absensi saat jadwal sedang berlangsung
    ...(() => {
      const j = attendanceOpenWindow(row);
      if (row.mode === 'online') return { absensiBisaDibuka: false, absensiInfoBuka: 'Absensi kegiatan online dibuka otomatis setelah kegiatan dinyatakan selesai. Peserta mengisi form unggah bukti kehadiran per sesi.' };
      const bisa = j.boleh && !['selesai', 'dibatalkan', 'draft', 'diajukan', 'ditolak'].includes(row.status);
      return { absensiBisaDibuka: bisa, absensiInfoBuka: bisa ? null : (j.alasan || 'Absensi tidak dapat dibuka untuk status kegiatan ini.') };
    })(),
    closing: row.status_pendaftaran === 'segera-ditutup',
    completed: row.status === 'selesai',
    cancelled: row.status === 'dibatalkan',
    statusSertifikat: row.sertifikat_status || null,
    statusSertifikatLabel: SERT_LABEL[row.sertifikat_status] || 'Belum Diajukan',
    submissionId: row.submission_id || null,

    // Konten
    ringkasan: row.ringkasan || '',
    description: row.ringkasan || row.deskripsi || '',
    deskripsi: row.deskripsi || '',
    tentang: row.deskripsi || '',
    about: row.deskripsi || '',
    manfaat: row.manfaat || '',
    targetPeserta: row.target_peserta || '',
    target: row.target_peserta || '',
    pemateri: pemateriList.join(', '),
    narasumber: pemateriList.map((nama) => ({ nama, link: true })),
    narasumberNama: pemateriList,
    speaker: pemateriList[0] || '',
    speakerInitials: initials(pemateriList[0] || ''),
    speakerRole: row.pemateri_peran || '',
    imageUrl: storage.publicUrl(row.poster) || row.image_url || '',
    image: storage.publicUrl(row.poster) || row.image_url || '',
    hasPoster: !!row.poster,
  };
}

const ATT_FRONT = { pending: 'pending', hadir: 'present', ditolak: 'rejected', 'tidak-hadir': 'absent' };
const REG_FRONT = { terdaftar: 'registered', waiting: 'waiting', dibatalkan: 'cancelled', selesai: 'completed' };

/** Satu catatan presensi peserta (dipakai portal peserta web & aplikasi mobile) */
function serializeMyAttendance(a) {
  return {
    id: a.id,
    date: toISODate(a.tanggal),
    status: ATT_FRONT[a.status],
    method: a.method,
    fileName: a.file_name || undefined,
    fileUrl: storage.publicUrl(a.file_data) || undefined,
    submittedAt: toISOStringWIB(a.submitted_at),
    reason: a.alasan_tolak || undefined,
  };
}

/** Pendaftaran milik peserta (format portal peserta) */
function serializeMyRegistration(reg, attendances = []) {
  const latest = attendances[attendances.length - 1];
  return {
    registrationId: reg.id,
    workshopId: reg.slug,
    workshopDbId: reg.workshop_id,
    status: REG_FRONT[reg.status],
    queue: reg.queue_no || undefined,
    registeredAt: toISOStringWIB(reg.registered_at),
    ...(latest ? {
      attendance: {
        id: latest.id,
        status: ATT_FRONT[latest.status],
        method: latest.method,
        fileName: latest.file_name || undefined,
        fileUrl: storage.publicUrl(latest.file_data) || undefined,
        submittedAt: toISOStringWIB(latest.submitted_at),
        reason: latest.alasan_tolak || undefined,
      },
    } : {}),
    // Presensi per hari kegiatan (kegiatan multi-hari), urut tanggal
    attendanceDays: attendances.map(serializeMyAttendance),
    // Syarat sertifikat: sesi hadir valid vs minimal % sesi
    kehadiran: syaratKehadiran({
      totalSesi: workshopDays(reg.tanggal_mulai, reg.tanggal_selesai, reg.tanggal_list).length,
      hadirSesi: new Set(attendances.filter((a) => a.status === 'hadir').map((a) => toISODate(a.tanggal))).size,
    }),
  };
}

const STATUS_DAFTAR = { terdaftar: 'Terdaftar', waiting: 'Dibatalkan', dibatalkan: 'Dibatalkan', selesai: 'Terdaftar' };

/** Gabungkan status presensi beberapa hari menjadi satu status peserta */
function overallAttendance(atts) {
  if (atts.some((a) => a.status === 'hadir')) return 'hadir-valid';
  if (atts.some((a) => a.status === 'pending')) return 'menunggu-verifikasi';
  if (atts.some((a) => a.status === 'ditolak')) return 'ditolak';
  if (atts.some((a) => a.status === 'tidak-hadir')) return 'tidak-hadir';
  return 'belum-hadir';
}

/** Peserta suatu kegiatan (format portal humas/sekretariat/mitra) */
/** syarat = { totalSesi } kegiatan (opsional) → status syarat sertifikat per peserta */
function serializeParticipant(reg, atts, workshopName, jenisKegiatan, syarat = null) {
  const status = overallAttendance(atts);
  const first = atts.find((a) => a.status === 'hadir') || atts.find((a) => a.status === 'pending') || atts[0];
  const waktu = first && first.status !== 'tidak-hadir' ? formatWaktuPresensi(first.submitted_at) : null;
  return {
    id: reg.id,
    registrationId: reg.id,
    userId: reg.user_id,
    nama: reg.nama,
    namaPeserta: reg.nama,
    email: reg.email,
    jenis: reg.jenis_peserta || 'Mahasiswa',
    nim: reg.nim || '',
    prodi: reg.prodi || '',
    kegiatan: workshopName,
    kegiatanId: reg.workshop_id,
    jenisKegiatan,
    statusPendaftaran: STATUS_DAFTAR[reg.status],
    statusDaftar: STATUS_DAFTAR[reg.status],
    registrationStatus: reg.status,
    queue: reg.queue_no,
    waktuPresensi: waktu,
    waktu,
    statusHadir: status,
    status,
    statusKehadiran: status,
    attendanceId: first ? first.id : null,
    metode: first ? first.method : null,
    fileName: first ? first.file_name : null,
    fileUrl: first ? storage.publicUrl(first.file_data) : null,
    alasanTolak: first ? first.alasan_tolak : null,
    lokasiCuriga: first ? first.lokasi_curiga || null : null,
    ...(syarat ? { kehadiran: syaratKehadiran({ ...syarat, hadirSesi: new Set(atts.filter((x) => x.status === 'hadir').map((x) => toISODate(x.tanggal))).size }) } : {}),
    presensiHarian: atts.map((a) => ({
      id: a.id, tanggal: toISODate(a.tanggal), status: a.status, metode: a.method,
      waktu: formatWaktuPresensi(a.submitted_at), fileName: a.file_name, fileUrl: storage.publicUrl(a.file_data), alasanTolak: a.alasan_tolak,
      lokasiCuriga: a.lokasi_curiga || null,
      lokasiAkurasi: a.lokasi_akurasi === null || a.lokasi_akurasi === undefined ? null : Number(a.lokasi_akurasi),
      lokasiSumber: a.lokasi_sumber || null,
    })),
  };
}

module.exports = {
  modeUjiLokasi,
  serializeWorkshop,
  serializeMyRegistration,
  serializeParticipant,
  overallAttendance,
  REG_FRONT,
  ATT_FRONT,
};
