const registrationsService = require('./registrations.service');
const { successResponse } = require('../../utils/response.util');

/**
 * Controller Layer untuk modul registrations
 */
class RegistrationsController {
  constructor() {
    this.service = registrationsService;
  }

  register = async (req, res) => {
    const data = await this.service.register(req.user, req.body.workshopId, req.body.jawaban);
    return successResponse(res, 'Pendaftaran berhasil', data, 201);
  };

  ubahJawaban = async (req, res) => successResponse(res, 'Jawaban formulir disimpan', await this.service.ubahJawaban(req.user, req.params.id, req.body.jawaban));

  berkasJawaban = async (req, res) => {
    const { buffer, type, nama } = await this.service.berkasJawaban(req.user, req.params.id, req.params.questionId);
    const aman = String(nama).replace(/[^\w.\- ]+/g, '_');
    res.set({ 'Content-Type': type, 'Content-Length': buffer.length, 'Cache-Control': 'private, no-store', 'Content-Disposition': `inline; filename="${aman}"`, 'X-Filename': aman });
    return res.send(buffer);
  };

  daftarRombongan = async (req, res) => successResponse(res, 'Pendaftaran rombongan diproses', await this.service.daftarRombongan(req.user, req.body), 201);

  rombonganSaya = async (req, res) => successResponse(res, 'Rombongan saya', await this.service.rombonganSaya(req.user, req.params.workshopId));

  cancel = async (req, res) => successResponse(res, 'Pendaftaran dibatalkan', await this.service.cancel(req.user, req.params.id));

  my = async (req, res) => successResponse(res, 'Pendaftaran saya', await this.service.my(req.user));

  list = async (req, res) => successResponse(res, 'Daftar peserta', await this.service.list(req.user, req.query));

  byWorkshop = async (req, res) => successResponse(res, 'Daftar peserta kegiatan', await this.service.list(req.user, { workshopId: req.params.workshopId }));
}

module.exports = new RegistrationsController();
