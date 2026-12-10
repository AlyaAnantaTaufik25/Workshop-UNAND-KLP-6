const storage = require('../../services/storage.service');
const { normalizeLayout } = require('../../services/certificateLayout');
const {
  formatRentang, formatTanggal, formatTanggalJam, toISODate, toISOStringWIB,
} = require('../../utils/format.util');

const issuerOf = (row) => (row.sumber === 'Mitra' ? (row.partner_nama || row.penyelenggara) : 'UNAND');

function serializeTemplate(t) {
  return {
    id: t.id,
    nama: t.nama,
    desainKey: t.desain_key || 'klasik',
    kategori: t.kategori || '',
    penerbit: t.penerbit,
    partnerId: t.partner_id,
    // Satu template bisa dipakai banyak kegiatan (dari pengajuan sertifikat tiap kegiatan)
    pemakaian: (t.pemakaian || []).map((u) => ({
      submissionId: u.sub_id,
      workshopId: u.workshop_id,
      nama: u.nama,
      tanggal: u.tanggal_mulai ? formatRentang(u.tanggal_mulai, u.tanggal_selesai) : '',
      bermitra: Boolean(u.partner_id),
      status: u.status,
      statusLabel: SUBMISSION_LABEL[u.status] || u.status,
      catatanTolak: u.catatan_tolak || '',
      waktuDitolak: u.ditolak_at ? formatTanggalJam(u.ditolak_at, ' WIB') : null,
    })),
    kegiatanTerkait: (t.pemakaian || []).map((u) => u.nama).join(', '),
    status: t.status,
    sudahDitandatangani: !!t.sudah_ditandatangani,
    orientasi: t.orientasi || 'Lanskap (A4)',
    warnaUtama: t.warna_utama || '#14532d',
    deskripsi: t.deskripsi || '',
    berkasNama: t.berkas_nama || '',
    hasBerkas: !!t.has_berkas,
    ukuran: t.ukuran || '',
    tanggalUnggah: formatTanggal(t.created_at),
    isLibrary: !!t.is_library,
    nomorMode: t.nomor_mode || 'urut',
    nomorFormat: t.nomor_format || '',
    nomorAwal: Number(t.nomor_awal || 1),
    // Posisi isian di atas berkas template (null = memakai tata letak bawaan)
    tataLetak: t.tata_letak ? normalizeLayout(t.tata_letak) : null,
    // Template Humas terakhir dikirim ke mitra untuk ditandatangani
    dikirimMitraAt: t.dikirim_mitra_at ? formatTanggalJam(t.dikirim_mitra_at, ' WIB') : null,
  };
}

const SUBMISSION_LABEL = {
  draf: 'Belum Diajukan Humas',
  'ditolak-sekretariat': 'Ditolak Sekretariat',
  'menunggu-mitra': 'Menunggu TTD Mitra',
  'menunggu-sekretariat': 'Diperiksa Sekretariat',
  'menunggu-rektor': 'Menunggu TTD Rektor',
  'siap-dikirim': 'Siap Dikirim',
  diterbitkan: 'Terkirim ke Peserta',
};

/** Isian awal nama & jabatan penandatangan untuk instansi mitra yang sedang login (isian terakhirnya) */
function penandatanganBawaan(s, partnerId) {
  const pre = Number(s.partner_id) === Number(partnerId) ? 'partner' : Number(s.partner2_id) === Number(partnerId) ? 'partner2' : null;
  if (!pre) return null;
  return { nama: s[`${pre}_ttd_nama`] || '', jabatan: s[`${pre}_ttd_jabatan`] || `Pimpinan ${s[`${pre}_nama`] || 'Mitra'}` };
}

function serializeSubmission(s, role, partnerId = null) {
  // Mitra: "menunggu-ttd" bila pimpinan instansinya belum tanda tangan, "menunggu-mitra-lain" bila tinggal mitra lain
  let status = s.status;
  if (role === 'mitra' && s.status === 'menunggu-mitra') {
    const sudahSaya = partnerId && ((s.partner_id === partnerId && s.mitra_signed_at) || (s.partner2_id === partnerId && s.mitra2_signed_at));
    status = sudahSaya ? 'menunggu-mitra-lain' : 'menunggu-ttd';
  }
  const namaMitra = [s.partner_nama, s.partner2_nama].filter(Boolean).join(' & ');
  return {
    id: s.id,
    workshopId: s.workshop_id,
    workshopSlug: s.slug,
    namaKegiatan: s.workshop_nama,
    jenis: s.jenis,
    sumber: s.sumber,
    mitra: namaMitra || s.penyelenggara,
    penyelenggara: namaMitra || s.penyelenggara,
    partnerId: s.partner_id || null,
    partner2Id: s.partner2_id || null,
    namaMitra1: s.partner_nama || null,
    namaMitra2: s.partner2_nama || null,
    // Sertifikat kegiatan bermitra: ditandatangani pimpinan seluruh mitra & diterbitkan mitra (tanpa Rektor)
    terbitOlehMitra: !!s.perlu_mitra && !s.perlu_rektor,
    jumlahSertifikat: Number(s.jumlah_hadir || 0),
    statusTandaTangan: status,
    status: s.status,
    tanggalPengajuan: formatTanggal(s.tanggal_pengajuan),
    isoTanggal: toISODate(s.tanggal_pengajuan),
    tanggalKegiatan: formatTanggal(s.tanggal_selesai),
    nomorSK: s.nomor_sk || '-',
    perluMitra: !!s.perlu_mitra,
    perluRektor: !!s.perlu_rektor,
    template: s.template_nama || '-',
    templateId: s.template_id,
    desainKey: s.desain_key || 'klasik',
    warnaUtama: s.warna_utama || '#14532d',
    penerimaContoh: s.penerima_contoh || '-',
    waktuTtdMitra: s.mitra_signed_at ? formatTanggalJam(s.mitra_signed_at, ' WIB') : null,
    waktuTtdRektor: s.rektor_signed_at ? formatTanggalJam(s.rektor_signed_at, ' WIB') : null,
    isoTtdRektor: toISOStringWIB(s.rektor_signed_at),
    penandatanganMitra: s.mitra_signer || null,
    jabatanMitra: s.mitra_signed_at ? s.mitra_jabatan || null : null,
    waktuTtdMitra2: s.mitra2_signed_at ? formatTanggalJam(s.mitra2_signed_at, ' WIB') : null,
    penandatanganMitra2: s.mitra2_signer || null,
    jabatanMitra2: s.mitra2_signed_at ? s.mitra2_jabatan || null : null,
    penandatanganRektor: s.rektor_signer || null,
    ttdRektorDiwakilkan: !!s.rektor_diwakilkan_by,
    pewakilRektor: s.rektor_wakil || null,
    mandatRektor: s.rektor_mandat || null,
    catatan: s.catatan || '',
    terverifikasi: !!s.verified_at,
    waktuVerifikasi: s.verified_at ? formatTanggalJam(s.verified_at, ' WIB') : null,
    verifikator: s.verifier || null,
    statusLabel: SUBMISSION_LABEL[s.status] || s.status,
    ...(role === 'mitra' && partnerId ? { penandatanganBawaan: penandatanganBawaan(s, partnerId) } : {}),
    nomorMode: s.nomor_mode || 'urut',
    nomorFormat: s.nomor_format || '',
    nomorAwal: Number(s.nomor_awal || 1),
    waktuDiteruskan: s.diteruskan_at ? formatTanggalJam(s.diteruskan_at, ' WIB') : null,
    // Sejak kapan pengajuan berada di antrean Rektor (ISO) — untuk ringkasan antrean & usia antrean
    menungguRektorSejak: s.status === 'menunggu-rektor' ? toISOStringWIB(s.diteruskan_at || s.verified_at || s.updated_at) : null,
    waktuDikirim: s.dikirim_at ? formatTanggalJam(s.dikirim_at, ' WIB') : null,
    otomatis: !!s.otomatis,
    waktuDiajukan: s.diajukan_at ? formatTanggalJam(s.diajukan_at, ' WIB') : null,
    catatanTolak: s.catatan_tolak || '',
    waktuDitolak: s.ditolak_at ? formatTanggalJam(s.ditolak_at, ' WIB') : null,
    mitraSignature: storage.publicUrl(s.mitra_signature),
    rektorSignature: storage.publicUrl(s.rektor_signature),
    mitraStamp: storage.publicUrl(s.mitra_stamp),
    mitra2Signature: storage.publicUrl(s.mitra2_signature),
    mitra2Stamp: storage.publicUrl(s.mitra2_stamp),
    rektorStamp: storage.publicUrl(s.rektor_stamp),
  };
}

function serializeCertificate(c) {
  return {
    id: c.code,
    dbId: c.id,
    workshopId: c.slug,
    number: c.nomor,
    issued: formatTanggal(c.issued_at),
    issuedIso: c.issued_at ? toISODate(c.issued_at) : '',
    recipient: c.nama_penerima,
    issuer: c.sumber === 'Mitra' && c.partner2_nama ? `${issuerOf(c)} & ${c.partner2_nama}` : issuerOf(c),
    issuerType: c.sumber === 'Mitra' ? 'mitra' : 'unand',
    kind: c.jenis,
    degree: c.gelar || '',
    additionalInfo: c.info_tambahan || '',
  };
}

module.exports = {
  serializeTemplate,
  serializeSubmission,
  serializeCertificate,
};
