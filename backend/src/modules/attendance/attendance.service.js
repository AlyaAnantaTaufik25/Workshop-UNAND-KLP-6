const { bacaLokasi, periksaLokasi } = require('../../utils/antiFakeGps.util');
const crypto = require('crypto');
const attendanceRepository = require('./attendance.repository');
const workshopsService = require('../workshops/workshops.service');
const { notFound, forbidden, unprocessable, badRequest, HttpError } = require('../../utils/http.util');
const { modeUjiLokasi } = require('../workshops/workshops.serializer');
const { attendanceSessionDate, distanceMeters, workshopDays, toISODate, onlineAttendanceDeadline } = require('../../utils/format.util');
const { audit } = require('../../services/audit.service');
const storage = require('../../services/storage.service');
const { isPartnerOf, partnersOf } = require('../../utils/partner.util');
const { kodeAktif } = require('../../utils/qrRotasi.util');

/**
 * Pengelola presensi: Humas (semua kegiatan — Humas yang membuka absensi) dan mitra penyelenggara
 * kegiatan bermitra (melihat absensi, verifikasi bukti, mencatat hadir manual).
 */
function pastikanPengelolaPresensi(w, user) {
  if (user.role === 'mitra' && !isPartnerOf(w, user.partnerId)) throw forbidden();
}

const MAX_UPLOAD = 2 * 1024 * 1024;

/** Error presensi dengan kode state yang dikenali portal peserta */
function attendanceError(state, message, status = 422) {
  const err = new HttpError(status, message, [{ state }]);
  err.state = state;
  return err;
}

/**
 * Business Logic Layer untuk modul attendance
 * Presensi offline: token QR dinamis + geofence GPS.
 * Presensi online: setelah kegiatan dinyatakan selesai peserta mengisi form (unggah bukti) per sesi;
 * langsung tercatat hadir tanpa verifikasi, panitia dapat melihat berkas buktinya.
 */
class AttendanceService {
  constructor() {
    this.repository = attendanceRepository;
  }

  /** Tanggal presensi = hari ini bila dalam rentang kegiatan, selain itu tanggal mulai */
  sessionDate(w) {
    return attendanceSessionDate(w.tanggal_mulai, w.tanggal_selesai, w.tanggal_list);
  }

  async ensureCanSubmit(user, workshopIdOrSlug, { tanggal: tanggalDiminta } = {}) {
    const w = await workshopsService.getRow(workshopIdOrSlug, user);
    const reg = await this.repository.findRegistration(user.id, w.id);
    if (!reg || reg.status === 'dibatalkan') throw attendanceError('not-registered', 'Anda belum terdaftar pada kegiatan ini');
    if (reg.status === 'waiting') throw attendanceError('waiting-list', 'Peserta waiting list belum dapat mengisi presensi');
    if (w.status === 'dibatalkan') throw attendanceError('cancelled', 'Kegiatan dibatalkan');
    if (w.mode === 'online') {
      if (w.status !== 'selesai') throw attendanceError('not-open', 'Absensi kegiatan online dibuka setelah kegiatan dinyatakan selesai oleh penyelenggara');
      if (w.status_presensi !== 'dibuka') throw attendanceError('closed', 'Absensi kegiatan ini sudah ditutup oleh penyelenggara');
      // Satu form per sesi: peserta memilih sesi yang diikuti
      const sesi = workshopDays(w.tanggal_mulai, w.tanggal_selesai, w.tanggal_list);
      const tanggal = tanggalDiminta ? String(tanggalDiminta).slice(0, 10) : sesi[0];
      if (!sesi.includes(tanggal)) throw badRequest('Sesi kegiatan tidak valid');
      const existing = await this.repository.findForDay(reg.id, tanggal);
      if (existing && existing.status === 'hadir') throw attendanceError('present', 'Absensi Anda untuk sesi ini sudah tercatat');
      return { w, reg, tanggal };
    }
    if (w.status_presensi !== 'dibuka') {
      throw attendanceError(w.status_presensi === 'ditutup' ? 'closed' : 'not-open', 'Sesi presensi tidak sedang dibuka');
    }
    // Absensi (online maupun offline) otomatis tutup tepat pada jam selesai kegiatan (WIB)
    {
      const d = onlineAttendanceDeadline(w);
      if (d && new Date() >= d.batas) {
        throw attendanceError('closed', `Absensi sudah ditutup pada jam selesai kegiatan (${d.batas.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }).replace(':', '.')} WIB)`);
      }
    }
    const tanggal = this.sessionDate(w);
    const existing = await this.repository.findForDay(reg.id, tanggal);
    if (existing && ['hadir', 'pending'].includes(existing.status)) {
      throw attendanceError(existing.status === 'hadir' ? 'present' : 'pending', 'Presensi Anda untuk sesi ini sudah tercatat');
    }
    return { w, reg, tanggal };
  }

  /** Presensi offline dengan kode QR dan validasi radius lokasi */
  async checkIn(user, body) {
    const { w, reg, tanggal } = await this.ensureCanSubmit(user, body.workshopId);
    const lokasi = bacaLokasi(body);
    const lat = Number(body.latitude);
    const lng = Number(body.longitude);
    let curiga = [];

    if (w.mode === 'online') {
      throw attendanceError('not-open', 'Absensi kegiatan online diisi lewat form unggah bukti kehadiran setelah kegiatan selesai');
    }
    if (w.mode === 'offline') {
      if (body.code) {
        if (!(await this.repository.validToken(w.id, body.code))) throw attendanceError('invalid-code', 'Kode presensi tidak valid atau kedaluwarsa');
      } else if (await this.repository.hasActiveTokens(w.id)) {
        throw attendanceError('invalid-code', 'Masukkan kode presensi dari panitia');
      }
      if (w.latitude !== null && w.longitude !== null && !modeUjiLokasi(w)) {
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) throw attendanceError('location-denied', 'Lokasi perangkat belum tersedia');
        // Anti fake GPS: mock location, akurasi tidak wajar, lokasi usang, perpindahan mustahil
        const hasil = periksaLokasi(lokasi, {
          terakhir: await this.repository.lokasiTerakhir(user.id),
          identikLain: await this.repository.koordinatIdentik(w.id, tanggal, user.id, lat, lng),
          sekarang: new Date(),
        });
        if (hasil.tolak) {
          await audit({
            user, action: 'attendance.fake_gps', entity: 'workshop', entityId: w.id,
            description: `${user.nama || 'Peserta'} ditolak presensi "${w.nama}": ${hasil.tolak.alasan}`,
            meta: { alasan: hasil.tolak.alasan, latitude: lat, longitude: lng, akurasi: lokasi.akurasi, sumber: lokasi.sumber, tanggal },
          });
          throw attendanceError(hasil.tolak.alasan === 'lokasi-usang' ? 'stale-location' : 'fake-gps', hasil.tolak.pesan);
        }
        curiga = hasil.curiga;
        const dist = distanceMeters(lat, lng, Number(w.latitude), Number(w.longitude));
        if (dist > Number(w.radius || 100)) {
          throw attendanceError('outside-radius', `Anda berada ${Math.round(dist)} m dari lokasi kegiatan (maksimal ${w.radius} m)`);
        }
      }
    }

    await this.repository.upsert(reg.id, tanggal, {
      status: 'hadir', method: 'qr-location', latitude: Number.isFinite(lat) ? lat : null, longitude: Number.isFinite(lng) ? lng : null,
      lokasi_akurasi: Number.isFinite(lokasi.akurasi) ? Math.min(lokasi.akurasi, 9999999) : null,
      lokasi_sumber: lokasi.sumber, lokasi_curiga: curiga.length ? curiga.join('; ').slice(0, 255) : null,
      submitted_at: new Date(), verified_at: new Date(), alasan_tolak: null, file_name: null, file_data: null,
    });
    return workshopsService.detail(w.id, user);
  }

  /** Presensi online: form unggah bukti per sesi → langsung hadir (panitia dapat melihat berkasnya) */
  async upload(user, body) {
    const { w, reg, tanggal } = await this.ensureCanSubmit(user, body.workshopId, { tanggal: body.tanggal });
    if (w.mode !== 'online') throw unprocessable('Unggah bukti kehadiran hanya untuk kegiatan online');
    const dataUrl = String(body.fileData || '');
    if (!body.fileName) throw badRequest('Nama berkas bukti wajib diisi');
    if (dataUrl && !/^data:(image\/(png|jpeg)|application\/pdf);base64,/.test(dataUrl)) throw badRequest('Bukti harus berupa PNG, JPG, atau PDF');
    if (dataUrl.length > MAX_UPLOAD * 1.4) throw badRequest('Ukuran bukti maksimal 2 MB');
    await this.repository.upsert(reg.id, tanggal, {
      status: 'hadir', method: 'upload', file_name: String(body.fileName).slice(0, 255), file_data: dataUrl ? storage.saveDataUrl(dataUrl, 'presensi') : null,
      submitted_at: new Date(), verified_at: new Date(), verified_by: null, alasan_tolak: null,
    });
    return workshopsService.detail(w.id, user);
  }

  /**
   * Sesi QR presensi baru (berlaku N menit). Kode yang ditampilkan DINAMIS: berganti setiap
   * 30 detik selama sesi berlaku (lihat utils/qrRotasi.util.js).
   */
  async generateQr(user, body) {
    const w = await workshopsService.getRow(body.workshopId, user);
    pastikanPengelolaPresensi(w, user);
    {
      const { bolehKelolaAbsensi, ALASAN_KELOLA_ABSENSI } = require('../../utils/partner.util');
      if (!bolehKelolaAbsensi(w, user)) throw forbidden(ALASAN_KELOLA_ABSENSI);
    }
    if (w.mode === 'online') throw unprocessable('Kegiatan online tidak memakai QR/kode presensi; peserta mengisi form unggah bukti setelah kegiatan selesai');
    const minutes = Math.min(Math.max(parseInt(body.minutes, 10) || 5, 1), 180);
    const benih = crypto.randomBytes(8).toString('hex');
    const expiresAt = new Date(Date.now() + minutes * 60000);
    await this.repository.createToken(w.id, benih, expiresAt, user.id);
    return { workshopId: w.id, ...kodeAktif(w.id, benih), expiresAt: expiresAt.toISOString(), minutes };
  }

  /** Kode QR yang sedang berlaku (dipanggil berkala oleh layar QR panitia) */
  async currentQr(user, workshopId) {
    const w = await workshopsService.getRow(workshopId, user);
    pastikanPengelolaPresensi(w, user);
    const sesi = await this.repository.activeSession(w.id);
    if (!sesi) return null;
    // DATETIME tersimpan dalam WIB (dateStrings) → ubah ke ISO
    const expiresAt = new Date(String(sesi.expires_at).replace(' ', 'T') + '+07:00').toISOString();
    return { workshopId: w.id, ...kodeAktif(w.id, sesi.token), expiresAt };
  }

  /** Verifikasi bukti presensi (hadir / ditolak) oleh humas atau mitra pemilik kegiatan */
  async verify(user, id, body) {
    const att = await this.repository.findById(id);
    if (!att) throw notFound('Data presensi tidak ditemukan');
    pastikanPengelolaPresensi(att, user);
    if (!['hadir', 'ditolak'].includes(body.status)) throw badRequest("Status harus 'hadir' atau 'ditolak'");
    if (body.status === 'ditolak' && !body.reason) throw unprocessable('Alasan penolakan wajib diisi');
    // Setelah sertifikat peserta terbit, kehadirannya tidak bisa ditolak lagi
    if (body.status === 'ditolak' && (await this.repository.hasCertificate(att.registration_id))) {
      throw unprocessable('Sertifikat peserta sudah diterbitkan, kehadiran tidak dapat ditolak lagi');
    }
    await this.repository.update(id, {
      status: body.status, alasan_tolak: body.status === 'ditolak' ? body.reason : null, verified_at: new Date(), verified_by: user.id,
    });
    // Setiap penolakan presensi (online maupun offline) dikabarkan ke peserta beserta alasannya
    if (body.status === 'ditolak') {
      await require('../certificates/certificates.repository').notify({
        user_id: att.user_id, judul: 'Presensi kamu ditolak',
        deskripsi: `${att.workshop_nama} · ${att.tanggal} · Alasan: ${body.reason}`.slice(0, 500),
        link: `/peserta/workshop/${att.workshop_slug}`,
      });
    }
    // Sertifikat kegiatan sudah terbit → terbitkan juga untuk peserta yang baru divalidasi
    if (body.status === 'hadir') {
      // require di sini untuk menghindari ketergantungan melingkar antar-service
      await require('../certificates/certificates.service').issueLateCertificates(att.workshop_id);
    }
    return workshopsService.detail(att.workshop_id, user);
  }

  /**
   * Presensi manual oleh panitia (Humas / Mitra pemilik kegiatan) untuk peserta kegiatan OFFLINE
   * yang tidak bisa presensi sendiri (HP mati, sinyal, kendala lokasi, dll.).
   * body: { registrationId, tanggal?, status: 'hadir' | 'tidak-hadir', alasan }
   */
  async manual(user, body) {
    const reg = await this.repository.findRegistrationById(body.registrationId);
    if (!reg) throw notFound('Pendaftaran peserta tidak ditemukan');
    const w = await workshopsService.getRow(reg.workshop_id, user);
    pastikanPengelolaPresensi(w, user);
    if (!['terdaftar', 'selesai'].includes(reg.status)) throw unprocessable('Hanya peserta terdaftar yang dapat dipresensikan');
    if (w.status === 'dibatalkan') throw unprocessable('Kegiatan dibatalkan');
    // Kegiatan online: kehadiran hanya lewat bukti yang diunggah peserta (diverifikasi / ditolak panitia)
    if (w.mode === 'online') throw unprocessable('Kegiatan online tidak dapat dipresensikan manual; kehadiran dinilai dari bukti yang diunggah peserta');
    // Absensi yang sedang dibuka panitia juga boleh diisi manual, walau status kegiatan belum "berlangsung"
    const absensiDibuka = w.status_presensi === 'dibuka';
    if (!absensiDibuka && !['berlangsung', 'selesai'].includes(w.status)) {
      throw unprocessable('Presensi manual hanya untuk kegiatan yang sedang berlangsung, sudah selesai, atau absensinya sedang dibuka');
    }
    const status = body.status || 'hadir';
    if (!['hadir', 'tidak-hadir'].includes(status)) throw badRequest("Status harus 'hadir' atau 'tidak-hadir'");
    if (status === 'tidak-hadir' && (await this.repository.hasCertificate(reg.id))) {
      throw unprocessable('Sertifikat peserta sudah diterbitkan, kehadiran tidak dapat dibatalkan lagi');
    }
    const alasan = String(body.alasan || '').trim();
    if (alasan.length < 5) throw badRequest('Tuliskan alasan presensi manual (minimal 5 karakter)');

    const days = workshopDays(w.tanggal_mulai, w.tanggal_selesai, w.tanggal_list);
    const tanggal = body.tanggal ? toISODate(body.tanggal) : this.sessionDate(w);
    if (!days.includes(tanggal)) throw badRequest('Tanggal bukan hari pelaksanaan kegiatan');
    // Tanggal yang belum tiba hanya boleh bila sama dengan sesi yang dicatat untuk presensi peserta saat absensi dibuka
    if (tanggal > toISODate(new Date()) && !(absensiDibuka && tanggal === this.sessionDate(w))) {
      throw badRequest('Tidak bisa mengisi presensi untuk tanggal yang belum tiba');
    }

    await this.repository.upsert(reg.id, tanggal, {
      status, method: 'manual', latitude: null, longitude: null, file_name: null, file_data: null,
      submitted_at: new Date(), verified_at: new Date(), verified_by: user.id,
      alasan_tolak: status === 'tidak-hadir' ? alasan.slice(0, 500) : null,
    });
    await audit({
      action: 'attendance.manual', entity: 'attendance', entityId: reg.id,
      description: `Presensi manual "${status === 'hadir' ? 'hadir' : 'tidak hadir'}" untuk ${reg.nama} pada ${tanggal} (${w.nama}). Alasan: ${alasan}`,
      meta: { workshopId: w.id, registrationId: reg.id, tanggal, status },
    });
    await require('../certificates/certificates.repository').notify({
      user_id: reg.user_id, judul: status === 'hadir' ? 'Kehadiran dicatat panitia' : 'Presensi diperbarui panitia',
      deskripsi: `${w.nama} · ${tanggal}`, link: `/peserta/workshop/${w.slug}`,
    });
    if (status === 'hadir') await require('../certificates/certificates.service').issueLateCertificates(w.id);
    return workshopsService.detail(w.id, user);
  }

  /** Rekap presensi kegiatan */
  async byWorkshop(user, workshopId) {
    const detail = await workshopsService.detail(workshopId, user);
    return { workshop: { id: detail.id, nama: detail.nama }, presensi: detail.presensi, rekap: detail.rekap };
  }
}

module.exports = new AttendanceService();
