const workshopsService = require('./workshops.service');
const { buildIcs } = require('../../services/calendar.service');
const { successResponse } = require('../../utils/response.util');

/**
 * Controller Layer untuk modul workshops
 */
class WorkshopsController {
  constructor() {
    this.service = workshopsService;
  }

  list = async (req, res) => successResponse(res, 'Daftar kegiatan', await this.service.list(req.user, req.query));
  kategori = async (req, res) => successResponse(res, 'Pilihan filter katalog', await this.service.kategori());
  kalender = async (req, res) => successResponse(res, 'Kalender kegiatan', await this.service.kalender(req.user, req.query));
  rekomendasi = async (req, res) => successResponse(res, 'Rekomendasi kegiatan', await this.service.rekomendasi(req.user, req.query));

  /** Berkas kalender (.ics) kegiatan — Google Calendar, Outlook, iPhone/Android */
  calendar = async (req, res) => {
    const w = await this.service.getRow(req.params.id, req.user);
    // Tautan rapat hanya dimasukkan bila pengguna berhak melihatnya (aturan sama dengan detail kegiatan)
    const { meetingUrl } = await this.service.detail(req.params.id, req.user);
    const ics = buildIcs({ ...w, meeting_url: meetingUrl || null, lokasiTeks: w.tempat || [w.gedung, w.ruangan].filter(Boolean).join(' · ') });
    res.set({ 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': `attachment; filename="${w.slug || w.id}.ics"` });
    return res.send(ics);
  };

  detail = async (req, res) => successResponse(res, 'Detail kegiatan', await this.service.detail(req.params.id, req.user));

  create = async (req, res) => successResponse(res, 'Kegiatan berhasil dibuat', await this.service.create(req.body, req.user), 201);

  update = async (req, res) => successResponse(res, 'Kegiatan berhasil diperbarui', await this.service.update(req.params.id, req.body, req.user));

  setujuiMitra = async (req, res) => successResponse(res, 'Persetujuan mitra tersimpan', await this.service.setujuiMitra(req.params.id, req.user));
  keputusanHumas = async (req, res) => successResponse(res, req.body?.keputusan === 'setujui' ? 'Kegiatan disetujui dan dipublikasikan' : 'Kegiatan ditolak dan tidak dipublikasikan', await this.service.keputusanHumas(req.params.id, req.body || {}, req.user));

  updateStatus = async (req, res) => {
    const { status, statusPendaftaran, statusPresensi } = req.body;
    const data = await this.service.update(req.params.id, { status, statusPendaftaran, statusPresensi }, req.user);
    return successResponse(res, 'Status kegiatan diperbarui', data);
  };

  dokumentasi = async (req, res) => successResponse(res, 'Dokumentasi kegiatan', await this.service.dokumentasi(req.params.id, req.user));

  tambahDokumentasi = async (req, res) => successResponse(res, 'Foto dokumentasi diunggah', await this.service.tambahDokumentasi(req.params.id, req.body, req.user), 201);

  hapusDokumentasi = async (req, res) => successResponse(res, 'Foto dokumentasi dihapus', await this.service.hapusDokumentasi(req.params.id, req.params.fotoId, req.user));

  laporanPdf = async (req, res) => {
    const { buffer, filename } = await this.service.laporanPdf(req.params.id, req.user);
    res.set({
      'Content-Type': 'application/pdf', 'Content-Length': buffer.length, 'Cache-Control': 'private, no-store',
      'Content-Disposition': `attachment; filename="${filename}"`, 'X-Filename': filename,
    });
    return res.send(buffer);
  };

  meetingLink = async (req, res) => successResponse(res, 'Link pertemuan diperbarui', await this.service.updateMeetingLink(req.params.id, req.body.meetingUrl, req.user));

  arsipkan = async (req, res) => successResponse(res, 'Kegiatan diarsipkan', await this.service.arsipkan(req.params.id, req.user, true));
  pulihkan = async (req, res) => successResponse(res, 'Kegiatan dipulihkan dari arsip', await this.service.arsipkan(req.params.id, req.user, false));

  remove = async (req, res) => {
    await this.service.remove(req.params.id, req.user);
    return successResponse(res, 'Kegiatan berhasil dihapus', null);
  };
}

module.exports = new WorkshopsController();
