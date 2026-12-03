const storage = require('../../services/storage.service');
const { normalizeLayout } = require('../../services/certificateLayout');
const {
  formatRentang, formatTanggal, formatTanggalJam, toISODate,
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
    workshopId: t.workshop_id,
    kegiatanTerkait: t.workshop_nama || '',
    tanggalKegiatan: t.workshop_tanggal_mulai ? formatRentang(t.workshop_tanggal_mulai, t.workshop_tanggal_selesai) : '',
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
    // Kegiatan terkait diselenggarakan bersama mitra (tidak diajukan dari template Humas)
    kegiatanMitra: !!t.workshop_partner_id,
    workshopPartnerIds: [t.workshop_partner_id, t.workshop_partner2_id].filter(Boolean),
    // Template Humas untuk kegiatan bermitra sudah dikirim ke mitra terkait untuk ditandatangani
    dikirimMitraAt: t.dikirim_mitra_at ? formatTanggalJam(t.dikirim_mitra_at, ' WIB') : null,
    // Pengajuan sertifikat kegiatan terkait (alur UNAND: ajukan → Sekretariat → Rektor)
    pengajuan: t.sub_id ? {
      id: t.sub_id,
      status: t.sub_status,
      statusLabel: SUBMISSION_LABEL[t.sub_status] || t.sub_status,
      templateIni: t.sub_template_id === t.id,
      catatanTolak: t.sub_catatan_tolak || '',
      waktuDitolak: t.sub_ditolak_at ? formatTanggalJam(t.sub_ditolak_at, ' WIB') : null,
    } : null,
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
    penandatanganMitra: s.mitra_signer || null,
    waktuTtdMitra2: s.mitra2_signed_at ? formatTanggalJam(s.mitra2_signed_at, ' WIB') : null,
    penandatanganMitra2: s.mitra2_signer || null,
    penandatanganRektor: s.rektor_signer || null,
    catatan: s.catatan || '',
    terverifikasi: !!s.verified_at,
    waktuVerifikasi: s.verified_at ? formatTanggalJam(s.verified_at, ' WIB') : null,
    verifikator: s.verifier || null,
    statusLabel: SUBMISSION_LABEL[s.status] || s.status,
    nomorMode: s.nomor_mode || 'urut',
    nomorFormat: s.nomor_format || '',
    nomorAwal: Number(s.nomor_awal || 1),
    waktuDiteruskan: s.diteruskan_at ? formatTanggalJam(s.diteruskan_at, ' WIB') : null,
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
