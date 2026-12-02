const storage = require('../../services/storage.service');
const { normalizeLayout } = require('../../services/certificateLayout');
const {
  formatTanggal, formatTanggalJam, toISODate,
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
    status: t.status,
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
  };
}

const SUBMISSION_LABEL = {
  'menunggu-mitra': 'Menunggu TTD Mitra',
  'menunggu-sekretariat': 'Diperiksa Sekretariat',
  'menunggu-rektor': 'Menunggu TTD Rektor',
  'siap-dikirim': 'Siap Dikirim',
  diterbitkan: 'Terkirim ke Peserta',
};

function serializeSubmission(s, role) {
  const status = role === 'mitra' && s.status === 'menunggu-mitra' ? 'menunggu-ttd' : s.status;
  return {
    id: s.id,
    workshopId: s.workshop_id,
    workshopSlug: s.slug,
    namaKegiatan: s.workshop_nama,
    jenis: s.jenis,
    sumber: s.sumber,
    mitra: s.partner_nama || s.penyelenggara,
    penyelenggara: s.partner_nama || s.penyelenggara,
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
    mitraSignature: storage.publicUrl(s.mitra_signature),
    rektorSignature: storage.publicUrl(s.rektor_signature),
    mitraStamp: storage.publicUrl(s.mitra_stamp),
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
    recipient: c.nama_penerima,
    issuer: issuerOf(c),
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
