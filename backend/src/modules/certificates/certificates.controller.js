const certificatesService = require('./certificates.service');
const { successResponse } = require('../../utils/response.util');

/**
 * Controller Layer untuk modul certificates
 */
class CertificatesController {
  constructor() {
    this.service = certificatesService;
  }

  // Template
  listTemplates = async (req, res) => successResponse(res, 'Daftar template sertifikat', await this.service.listTemplates(req.user, req.query));
  createTemplate = async (req, res) => successResponse(res, 'Template berhasil ditambahkan', await this.service.createTemplate(req.body, req.user), 201);
  ubahNamaPenerima = async (req, res) => successResponse(res, 'Nama di sertifikat disimpan', await this.service.ubahNamaPenerima(req.params.id, req.body, req.user));

  updateTemplateLayout = async (req, res) => successResponse(res, 'Posisi isian template diperbarui', await this.service.updateTemplateLayout(req.params.id, req.body, req.user));

  updateTemplate = async (req, res) => successResponse(res, 'Template berhasil diperbarui', await this.service.updateTemplate(req.params.id, req.body, req.user));
  deleteTemplate = async (req, res) => {
    await this.service.deleteTemplate(req.params.id, req.user);
    return successResponse(res, 'Template berhasil dihapus', null);
  };
  templateFile = async (req, res) => successResponse(res, 'Berkas template', await this.service.templateFile(req.params.id, req.user, { isi: req.query.isi === '1' }));

  // Pengajuan & TTE
  listSubmissions = async (req, res) => successResponse(res, 'Daftar pengajuan sertifikat', await this.service.listSubmissions(req.user));
  getSubmission = async (req, res) => successResponse(res, 'Detail pengajuan sertifikat', await this.service.getSubmission(req.params.id, req.user));
  createSubmission = async (req, res) => successResponse(res, 'Sertifikat berhasil diajukan', await this.service.createSubmission(req.body, req.user), 201);
  verifySubmission = async (req, res) => successResponse(res, 'Draft sertifikat diverifikasi', await this.service.verifySubmission(req.params.id, req.body, req.user));
  forwardSubmission = async (req, res) => successResponse(res, 'Pengajuan diteruskan', await this.service.forwardSubmission(req.params.id, req.body || {}, req.user));
  kegiatanUntukTemplate = async (req, res) => successResponse(res, 'Kegiatan untuk template', await this.service.kegiatanUntukTemplate(req.params.id, req.user));

  pakaiTemplate = async (req, res) => successResponse(res, 'Template dipakai untuk kegiatan', await this.service.pakaiTemplate(req.params.id, req.body, req.user));
  tolakSubmission = async (req, res) => successResponse(res, 'Pengajuan ditolak dan dikembalikan ke Humas', await this.service.tolakSubmission(req.params.id, req.body || {}, req.user));
  sendSubmission = async (req, res) => successResponse(res, 'Sertifikat dikirim ke peserta', await this.service.sendSubmission(req.params.id, req.user));
  signBatch = async (req, res) => {
    const data = await this.service.signBatch(req.body, req.user);
    return successResponse(res, `${data.berhasil} pengajuan berhasil ditandatangani${data.gagal ? `, ${data.gagal} gagal` : ''}`, data);
  };

  signWakilRektor = async (req, res) => successResponse(res, 'Tanda tangan Rektor berhasil dibubuhkan atas nama Rektor', await this.service.signWakilRektor(req.params.id, req.body, req.user));
  signSubmission = async (req, res) => successResponse(res, 'Tanda tangan elektronik berhasil dibubuhkan', await this.service.signSubmission(req.params.id, req.body, req.user));

  // Sertifikat
  my = async (req, res) => successResponse(res, 'Sertifikat saya', await this.service.myCertificates(req.user));
  /** Kirim PDF pratinjau (tampil di halaman, tidak diunduh) */
  sendPreview = (res, buffer) => {
    res.set({ 'Content-Type': 'application/pdf', 'Content-Length': buffer.length, 'Cache-Control': 'private, no-store' });
    return res.send(buffer);
  };

  templateDraftPreview = async (req, res) => this.sendPreview(res, await this.service.previewDraft(req.body || {}, req.user));

  templatePreview = async (req, res) => this.sendPreview(res, await this.service.previewTemplate(req.params.id, req.user));

  submissionPreview = async (req, res) => this.sendPreview(res, await this.service.previewSubmission(req.params.id, req.query, req.user));

  certificatePdf = async (req, res) => {
    const { buffer, filename } = await this.service.certificatePdf(req.params.code, req.user, { prefetch: req.query.prefetch === '1' });
    const headers = { 'Content-Type': 'application/pdf', 'Content-Length': buffer.length, 'Cache-Control': 'private, no-store', 'X-Filename': filename };
    // Hanya untuk tautan unduh langsung; pengambilan via XHR/fetch memberi nama berkas sendiri
    if (req.query.download) headers['Content-Disposition'] = `attachment; filename="${filename}"`;
    res.set(headers);
    return res.send(buffer);
  };

  sertifikatKegiatan = async (req, res) => successResponse(res, 'Sertifikat kegiatan', await this.service.daftarSertifikatKegiatan(req.params.workshopId, req.user));

  zipKegiatan = async (req, res) => {
    const { buffer, filename, jumlah } = await this.service.zipSertifikatKegiatan(req.params.workshopId, req.user);
    res.set({
      'Content-Type': 'application/zip', 'Content-Length': buffer.length, 'Cache-Control': 'private, no-store',
      'Content-Disposition': `attachment; filename="${filename}"`, 'X-Filename': filename, 'X-Jumlah': String(jumlah),
    });
    return res.send(buffer);
  };

  kirimUlang = async (req, res) => {
    const hasil = await this.service.kirimUlangSertifikat(req.params.workshopId, req.body || {}, req.user);
    return successResponse(res, hasil.dikirim ? `Pemberitahuan dikirim ulang ke ${hasil.dikirim} peserta` : 'Tidak ada peserta yang perlu dikirimi ulang', hasil);
  };

  verify = async (req, res) => successResponse(res, 'Sertifikat valid', await this.service.verifyCertificate(req.params.serialNumber));

}

module.exports = new CertificatesController();
