const repo = require('./certificates.repository');
const authService = require('../auth/auth.service');
const workshopsService = require('../workshops/workshops.service');
const storage = require('../../services/storage.service');
const { normalizeLayout, normalizePosisiTtd } = require('../../services/certificateLayout');
const { buildCertificatePdf, authenticityCode, fileKind } = require('../../services/certificatePdf.service');
const { audit, hashDocument } = require('../../services/audit.service');
const {
  serializeTemplate, serializeSubmission, serializeCertificate,
} = require('./certificates.serializer');
const { notFound, forbidden, badRequest, unprocessable } = require('../../utils/http.util');
const { toISODate, formatTanggal } = require('../../utils/format.util');
const { isPartnerOf, partnerSlot, partnersOf } = require('../../utils/partner.util');

/** Pengajuan kegiatan bermitra yang ditandatangani & diterbitkan sendiri oleh mitra (tanpa Sekretariat/Rektor) */
const terbitOlehMitra = (s) => !!s.perlu_mitra && !s.perlu_rektor;

/** Kolom penomoran dari body (template / verifikasi Sekretariat) */
function numberingColumns(body) {
  const data = {};
  if (body.nomorMode !== undefined) {
    if (!['urut', 'sama'].includes(body.nomorMode)) throw badRequest("Mode penomoran harus 'urut' atau 'sama'");
    data.nomor_mode = body.nomorMode;
  }
  if (body.nomorFormat !== undefined) data.nomor_format = String(body.nomorFormat || '').trim().slice(0, 120) || null;
  if (body.nomorAwal !== undefined) data.nomor_awal = Math.max(1, parseInt(body.nomorAwal, 10) || 1);
  // Nomor urut: posisi nomor harus ditandai {n} — tanpa itu nomor tidak dapat diurutkan
  const mode = body.nomorMode !== undefined ? body.nomorMode : 'urut';
  if (mode === 'urut' && data.nomor_format && !data.nomor_format.includes('{n}')) {
    throw badRequest('Format nomor urut wajib memuat {n} sebagai posisi nomor urut, mis. {n}/UN16/WS/XI/2026. Pilih "Satu nomor untuk semua" bila nomornya sama.');
  }
  return data;
}
/**
 * Penomoran bawaan template disalin ke pengajuan hanya bila template memang memuat format nomor.
 * Template Humas tidak berisi nomor (nomor diisi Sekretariat Rektor), sehingga mengganti template
 * tidak menghapus nomor yang sudah diisi Sekretariat.
 */
const nomorTemplate = (t) => (t && String(t.nomor_format || '').trim()
  ? { nomor_mode: t.nomor_mode, nomor_format: t.nomor_format, nomor_awal: t.nomor_awal } : {});
const pick = (obj, keys) => Object.fromEntries(keys.filter((k) => obj[k] !== undefined).map((k) => [k, obj[k]]));

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
const MAX_FILE = 5 * 1024 * 1024;
// Pengajuan yang belum diteruskan ke Rektor: template & penomoran masih boleh berubah
const STATUS_BELUM_DITERUSKAN = ['draf', 'menunggu-mitra', 'menunggu-sekretariat', 'ditolak-sekretariat'];

/** Nomor peserta pertama menurut pengaturan penomoran (sama dengan aturan penerbitan) */
function contohNomor(s, jumlah = 1) {
  const fmt = s.nomor_format && String(s.nomor_format).trim();
  if (fmt && s.nomor_mode === 'sama') return fmt;
  const awal = Number(s.nomor_awal) || 1;
  const width = Math.max(3, String(awal + Number(jumlah || 1)).length);
  const num = String(awal).padStart(width, '0');
  if (fmt) return fmt.includes('{n}') ? fmt.replace('{n}', num) : `${fmt}${num}`;
  const end = toISODate(s.tanggal_selesai) || toISODate(new Date());
  const month = ROMAN[Number(end.slice(5, 7)) - 1];
  const seq = `${String(s.workshop_id || 0).padStart(3, '0')}001`;
  return s.sumber === 'Mitra' ? `SRT-M${s.partner_id || 0}-${end.slice(0, 4)}-${seq}` : `${seq}/UN16/WS/${month}/${end.slice(0, 4)}`;
}

/**
 * Stempel yang diunggah saat TTE: harus gambar PNG/JPG (format yang dapat dimuat di PDF sertifikat),
 * maksimal ±3 MB. Stempel tidak valid DITOLAK dengan pesan jelas (bukan diabaikan diam-diam).
 */
function simpanStempel(raw) {
  if (!raw) return null;
  const v = String(raw);
  if (!/^data:image\/(png|jpeg|jpg);base64,/.test(v)) throw badRequest('Stempel harus berupa gambar PNG atau JPG');
  if (v.length > 4_000_000) throw badRequest('Ukuran stempel terlalu besar (maksimal 3 MB)');
  return storage.saveDataUrl(v, 'stamps');
}

/**
 * Business Logic Layer untuk modul certificates
 */
class CertificatesService {
  constructor() {
    this.repository = repo;
  }

  // ════════════════ TEMPLATE ════════════════

  async listTemplates(user, query = {}) {
    const library = query.library === undefined ? undefined : ['1', 'true'].includes(String(query.library));
    const scope = user.role === 'mitra' ? { partnerId: user.partnerId || -1 } : { ownerUnand: true };
    return (await repo.templates({ ...scope, library })).map(serializeTemplate);
  }

  async getTemplate(id, user, { ubah = false } = {}) {
    const t = await repo.template(id);
    if (!t) throw notFound('Template tidak ditemukan');
    if (user.role === 'mitra' && t.partner_id !== user.partnerId) {
      // Template Humas / mitra lain yang dipakai pengajuan kegiatan instansi ini: boleh dilihat, tidak diubah
      const [[dipakai]] = await repo.db.query(
        `SELECT 1 FROM certificate_submissions s JOIN workshops w ON w.id = s.workshop_id
          WHERE s.template_id = ? AND (w.partner_id = ? OR w.partner2_id = ?) LIMIT 1`,
        [t.id, user.partnerId || -1, user.partnerId || -1]
      );
      if (ubah || !dipakai) {
        throw forbidden(dipakai ? (t.partner_id ? 'Template ini diunggah oleh mitra lain; instansi Anda cukup menandatangani' : 'Template ini dibuat Humas; instansi Anda cukup menandatangani') : undefined);
      }
    }
    return t;
  }

  async templateColumns(body, user) {
    const data = {};
    const map = { nama: 'nama', desainKey: 'desain_key', kategori: 'kategori', orientasi: 'orientasi', warnaUtama: 'warna_utama', deskripsi: 'deskripsi', berkasNama: 'berkas_nama', ukuran: 'ukuran', status: 'status' };
    for (const [k, col] of Object.entries(map)) if (body[k] !== undefined) data[col] = body[k] === '' ? null : body[k];
    if (data.status && !['dapat-dipakai', 'dipakai', 'diterbitkan'].includes(data.status)) throw badRequest('Status template tidak valid');
    if (body.tataLetak !== undefined) data.tata_letak = body.tataLetak ? JSON.stringify(normalizeLayout(body.tataLetak)) : null;
    if (body.berkas !== undefined) {
      const file = body.berkas ? String(body.berkas) : null;
      if (file && !/^data:(application\/pdf|image\/(png|jpeg));base64,/.test(file)) throw badRequest('Berkas template harus PDF, PNG, atau JPG');
      if (file && file.length > MAX_FILE * 1.4) throw badRequest('Ukuran berkas template maksimal 5 MB');
      data.berkas_data = file ? storage.saveDataUrl(file, 'templates') : null;
      if (file && !data.ukuran) data.ukuran = `${(storage.byteSize(file) / 1024 / 1024).toFixed(1)} MB`;
    }
    // Nomor sertifikat diisi Sekretariat Rektor; Humas tidak dapat mengatur/mengubah penomoran
    if (user.role !== 'humas') Object.assign(data, numberingColumns(body));
    // Template berdiri sendiri (bisa dipakai banyak kegiatan) — kegiatan dipilih lewat "Pakai untuk kegiatan"
    if (user.role === 'mitra') {
      data.partner_id = user.partnerId;
      const me = await authService.me(user.id);
      data.penerbit = me.instansi || 'Mitra';
    } else if (body.penerbit !== undefined) {
      data.penerbit = body.penerbit || 'UNAND';
    }
    return data;
  }

  async createTemplate(body, user) {
    const data = await this.templateColumns(body, user);
    if (!data.nama) throw badRequest('Nama template wajib diisi');
    if (!data.penerbit) data.penerbit = 'UNAND';
    const id = await repo.insert('certificate_templates', data);
    return serializeTemplate(await repo.template(id));
  }

  async updateTemplate(id, body, user) {
    const t = await this.getTemplate(id, user, { ubah: true });
    if (t.status === 'diterbitkan' || t.sudah_ditandatangani) {
      throw unprocessable('Template yang sudah ditandatangani atau diterbitkan tidak dapat diubah');
    }
    const cols = await this.templateColumns(body, user);
    await repo.updateRow('certificate_templates', id, cols);
    // Penomoran template ikut berlaku untuk pengajuan yang belum diteruskan ke Rektor
    const numbering = pick(cols, ['nomor_mode', 'nomor_format', 'nomor_awal']);
    if (Object.keys(numbering).length) {
      await repo.db.query(`UPDATE certificate_submissions SET ? WHERE template_id = ? AND status IN (${STATUS_BELUM_DITERUSKAN.map(() => '?').join(', ')})`, [numbering, id, ...STATUS_BELUM_DITERUSKAN]);
    }
    return serializeTemplate(await repo.template(id));
  }

  /**
   * Atur posisi isian (nama, nomor, TTD, QR, kode) pada template yang sudah dipakai pengajuan.
   * Hanya tata letak yang berubah — desain, kegiatan, dan penomoran tetap. Terkunci setelah
   * sertifikat diterbitkan ke peserta.
   */
  async updateTemplateLayout(id, body, user) {
    const t = await this.getTemplate(id, user, { ubah: true });
    if (t.is_library) throw unprocessable('Template bawaan tidak memiliki berkas desain untuk diatur');
    const [[terbit]] = await repo.db.query("SELECT 1 FROM certificate_submissions WHERE template_id = ? AND status = 'diterbitkan' LIMIT 1", [t.id]);
    if (terbit) throw unprocessable('Sertifikat dengan template ini sudah diterbitkan — posisi isian tidak dapat diubah lagi');
    if (!body || !body.tataLetak || typeof body.tataLetak !== 'object') throw badRequest('Tata letak wajib diisi');
    await repo.updateRow('certificate_templates', t.id, { tata_letak: JSON.stringify(normalizeLayout(body.tataLetak)) });
    await audit({ action: 'certificate.template_layout', entity: 'certificate_template', entityId: t.id,
      description: `Posisi isian template "${t.nama}" diatur ulang oleh ${user.nama || user.role}` });
    return serializeTemplate(await repo.template(t.id));
  }

  async deleteTemplate(id, user) {
    const t = await this.getTemplate(id, user, { ubah: true });
    // Cek status DAN pemakaian nyata: template yang terpasang di pengajuan yang sudah diajukan tidak boleh dihapus
    // (pengajuan draf / ditolak melepas template otomatis lewat ON DELETE SET NULL)
    const [[{ n }]] = await repo.db.query(
      "SELECT COUNT(*) AS n FROM certificate_submissions WHERE template_id = ? AND status NOT IN ('draf', 'ditolak-sekretariat')", [id]
    );
    if (t.status !== 'dapat-dipakai' || Number(n) > 0) throw unprocessable('Template yang sedang dipakai tidak dapat dihapus');
    await repo.deleteRow('certificate_templates', id);
  }

  async templateFile(id, user, { isi = false } = {}) {
    const t = await this.getTemplate(id, user);
    const hasil = { nama: t.berkas_nama, dataUrl: storage.publicUrl(t.berkas_data), url: storage.publicUrl(t.berkas_data) };
    // Isi berkas sebagai data URL (editor tata letak): tidak lewat tautan .pdf yang sering
    // dicegat pengelola unduhan (IDM dkk.) sehingga editor gagal memuat desain
    if (isi && t.berkas_data && !t.is_library) {
      const buf = storage.readBuffer(t.berkas_data);
      const kind = buf && fileKind(buf);
      if (kind) hasil.isi = `data:${{ pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg' }[kind]};base64,${buf.toString('base64')}`;
    }
    return hasil;
  }

  // ════════════════ PENGAJUAN & TTE ════════════════

  async listSubmissions(user) {
    const rows = await repo.submissions(user.role === 'mitra' ? { partnerId: user.partnerId || -1 } : {});
    // Draf (template belum diajukan Humas) belum tampil di Sekretariat;
    // Rektor hanya melihat pengajuan yang sudah diterima & diteruskan Sekretariat
    const sembunyi = {
      sekretariat: ['draf'],
      rektor: ['draf', 'menunggu-mitra', 'menunggu-sekretariat', 'ditolak-sekretariat'],
    }[user.role] || [];
    // Sertifikat yang diterbitkan sendiri oleh mitra tidak melewati Sekretariat & Rektor
    const lewatRektor = (s) => !(['sekretariat', 'rektor'].includes(user.role) && terbitOlehMitra(s));
    return rows.filter((s) => !sembunyi.includes(s.status) && lewatRektor(s)).map((s) => serializeSubmission(s, user.role, user.partnerId));
  }

  async getSubmissionRow(id, user) {
    const s = await repo.submission(id);
    if (!s) throw notFound('Pengajuan sertifikat tidak ditemukan');
    if (user.role === 'mitra' && !isPartnerOf(s, user.partnerId)) throw forbidden();
    return s;
  }

  async getSubmission(id, user) {
    const s = await this.getSubmissionRow(id, user);
    const data = serializeSubmission(s, user.role, user.partnerId);
    const attendees = await repo.attendeesOf(s.workshop_id);
    data.penerima = attendees.map((a) => ({
      userId: a.user_id, nama: a.nama, namaAkun: a.nama_akun, namaKustom: Boolean(Number(a.nama_kustom)), email: a.email, nomor: a.nomor || null,
    }));
    data.mitraSignature = storage.publicUrl(s.mitra_signature);
    data.rektorSignature = storage.publicUrl(s.rektor_signature);
    data.mitraStamp = storage.publicUrl(s.mitra_stamp);
    data.mitra2Signature = storage.publicUrl(s.mitra2_signature);
    data.mitra2Stamp = storage.publicUrl(s.mitra2_stamp);
    data.rektorStamp = storage.publicUrl(s.rektor_stamp);
    return data;
  }

  /** Template awal pengajuan: desain bawaan; Humas/mitra memilih template lewat "Pakai untuk kegiatan" */
  async templateForWorkshop() {
    const [lib] = await repo.db.query('SELECT * FROM certificate_templates WHERE is_library = 1 ORDER BY id LIMIT 1');
    return lib[0] || null;
  }

  /**
   * Permintaan tanda tangan dibuat OTOMATIS setelah kegiatan selesai:
   *  - kegiatan bersama mitra → ke Mitra dulu, lalu Sekretariat Rektor
   *  - kegiatan UNAND saja → draf; Humas memilih template lalu klik "Ajukan" ke Sekretariat Rektor
   * Mengembalikan id pengajuan (yang sudah ada dibiarkan).
   */
  async ensureSubmission(workshopId, { userId = null, otomatis = true } = {}) {
    const existing = await repo.submissionByWorkshop(workshopId);
    if (existing) return existing.id;
    const [[w]] = await repo.db.query('SELECT id, nama, partner_id, partner2_id, status FROM workshops WHERE id = ?', [workshopId]);
    // Sertifikat baru diurus setelah kegiatan selesai
    if (!w || w.status !== 'selesai') return null;
    const tpl = await this.templateForWorkshop(w);
    const perluMitra = !!w.partner_id;
    const status = perluMitra ? 'menunggu-mitra' : 'draf';
    const id = await repo.insert('certificate_submissions', {
      // Alur standar (1 mitra / UNAND): Mitra → Sekretariat Rektor → Rektor → Sekretariat terbitkan
      // Khusus kolaborasi 2 mitra: ditandatangani kedua pimpinan mitra lalu diterbitkan mitra
      workshop_id: w.id, template_id: tpl ? tpl.id : null, perlu_mitra: perluMitra ? 1 : 0, perlu_rektor: w.partner2_id ? 0 : 1, status,
      tanggal_pengajuan: new Date(), diajukan_oleh: userId, otomatis: otomatis ? 1 : 0,
      nomor_mode: tpl?.nomor_mode || 'urut', nomor_format: tpl?.nomor_format || null, nomor_awal: tpl?.nomor_awal || 1,
    });
    if (tpl && !tpl.is_library && status !== 'draf') await repo.updateRow('certificate_templates', tpl.id, { status: 'dipakai' });
    if (perluMitra) {
      for (const pid of partnersOf(w)) {
        await repo.notify({ role_code: 'mitra', partner_id: pid, judul: 'Permintaan Tanda Tangan Sertifikat', deskripsi: `${w.nama}${w.status === 'selesai' ? ' telah selesai' : ''} — bubuhkan tanda tangan pimpinan Anda`, link: `/mitra/tanda-tangan/${id}` });
      }
    } else if (otomatis) {
      await repo.notify({ role_code: 'humas', judul: 'Pakai Template Sertifikat', deskripsi: `${w.nama} telah selesai — buka Kelola Template lalu klik "Pakai untuk kegiatan"`, link: '/humas/template-sertifikat' });
    }
    await audit({ action: 'certificate.request', entity: 'certificate_submission', entityId: id, description: `Permintaan tanda tangan "${w.nama}" dibuat ${otomatis ? 'otomatis' : 'manual'} (${status})`, meta: { templateId: tpl?.id || null } });
    return id;
  }

  /** Buat permintaan untuk semua kegiatan yang sudah selesai tetapi belum punya pengajuan (dipanggil scheduler) */
  async ensureSubmissionsForFinished() {
    const [rows] = await repo.db.query(
      `SELECT w.id FROM workshops w LEFT JOIN certificate_submissions s ON s.workshop_id = w.id
       WHERE s.id IS NULL AND w.status = 'selesai'`
    );
    for (const r of rows) await this.ensureSubmission(r.id);
    return rows.length;
  }

  /** Humas: kirim permintaan tanda tangan sekarang (bila belum dibuat otomatis) */
  async createSubmission(body, user) {
    const w = await workshopsService.getRow(body.workshopId, user);
    if (w.status !== 'selesai') throw unprocessable('Sertifikat baru dapat diurus setelah kegiatan selesai');
    const id = await this.ensureSubmission(w.id, { userId: user.id, otomatis: false });
    if (body.templateId) {
      const sub = await repo.submission(id);
      if (STATUS_BELUM_DITERUSKAN.includes(sub.status)) {
        const t = await repo.template(body.templateId);
        if (!t) throw notFound('Template tidak ditemukan');
        if (t.partner_id && !isPartnerOf(w, t.partner_id)) throw badRequest('Template mitra lain tidak dapat dipakai');
        const lain = await this.kegiatanLainPemakai(t, w.id);
        if (lain) throw unprocessable(`Template sudah dipakai untuk "${lain.nama}". Satu template hanya untuk satu kegiatan.`);
        await repo.updateRow('certificate_submissions', id, { template_id: t.id, ...nomorTemplate(t) });
        // Tandai template dipakai; template sebelumnya kembali tersedia bila tidak dipakai pengajuan lain
        if (sub.template_id && sub.template_id !== t.id) {
          await repo.db.query(
            `UPDATE certificate_templates SET status = 'dapat-dipakai'
             WHERE id = ? AND status = 'dipakai' AND NOT EXISTS (SELECT 1 FROM certificate_submissions WHERE template_id = ? AND id <> ?)`,
            [sub.template_id, sub.template_id, id]
          );
        }
        if (!t.is_library) await repo.updateRow('certificate_templates', t.id, { status: 'dipakai' });
      }
    }
    // Kegiatan UNAND saja: permintaan dari Humas langsung diajukan ke Sekretariat Rektor
    const sub = await repo.submission(id);
    if (!w.partner_id && ['draf', 'ditolak-sekretariat'].includes(sub.status)) await this.ajukanSubmission(sub, user);
    return this.getSubmission(id, user);
  }

  /**
   * Alasan template tidak dapat dipakai untuk kegiatan w (null = boleh).
   * Aturan: kegiatan harus SELESAI; Humas memakai template UNAND (kegiatan UNAND → diajukan ke
   * Sekretariat, kegiatan bermitra → dikirim ke mitra); mitra memakai template instansinya sendiri
   * untuk kegiatan instansinya. Pengajuan yang sudah ditandatangani/diproses tidak bisa diganti.
   */
  /** Kegiatan lain yang sudah memakai template ini (satu template = satu kegiatan), atau null */
  async kegiatanLainPemakai(t, workshopId) {
    if (!t || t.is_library) return null;
    const [[lain]] = await repo.db.query(
      `SELECT w.id, w.nama FROM certificate_submissions s JOIN workshops w ON w.id = s.workshop_id
        WHERE s.template_id = ? AND s.workshop_id <> ? ORDER BY s.id LIMIT 1`, [t.id, workshopId || 0]
    );
    return lain || null;
  }

  async alasanTidakBisaPakai(t, w, sub, user, pemakaiLain) {
    if (w.status !== 'selesai') return 'Kegiatan belum selesai';
    const lain = pemakaiLain !== undefined ? pemakaiLain : await this.kegiatanLainPemakai(t, w.id);
    if (lain && Number(lain.id) !== Number(w.id)) return `Template sudah dipakai untuk "${lain.nama}"`;
    if (sub && sub.status === 'diterbitkan') return 'Sertifikat sudah diterbitkan';
    if (sub && (sub.mitra_signed_at || sub.mitra2_signed_at || sub.rektor_signed_at)) return 'Sertifikat sudah ditandatangani';
    if (user.role === 'mitra') {
      if (!isPartnerOf(w, user.partnerId)) return 'Bukan kegiatan instansi Anda';
      if (sub && sub.status !== 'menunggu-mitra') return 'Sertifikat sedang diproses';
      return null;
    }
    if (!w.partner_id) {
      if (sub && !['draf', 'ditolak-sekretariat'].includes(sub.status)) return 'Sudah diajukan ke Sekretariat Rektor';
      return null;
    }
    if (sub && sub.status !== 'menunggu-mitra') return 'Sertifikat sedang diproses';
    const [[akun]] = await repo.db.query(
      `SELECT COUNT(*) AS n FROM users u JOIN roles r ON r.id = u.role_id
        WHERE r.code = 'mitra' AND u.status = 'Aktif' AND u.partner_id IN (?)`, [partnersOf(w)]
    );
    if (!Number(akun.n)) return 'Mitra penyelenggara belum punya akun aktif';
    return null;
  }

  /** Kegiatan selesai yang dapat diberi template ini (untuk dialog "Pakai untuk kegiatan") */
  async kegiatanUntukTemplate(templateId, user) {
    // 'baru': template yang sedang dibuat (form Tambah Template) — belum dipakai kegiatan mana pun
    const baru = String(templateId) === 'baru';
    const t = baru ? { id: 0, is_library: 0 } : await this.getTemplate(templateId, user, { ubah: true });
    if (t.is_library) throw unprocessable('Template bawaan tidak dipakai dari sini');
    const [rows] = await repo.db.query(
      `SELECT w.id, w.nama, w.status, w.partner_id, w.partner2_id, w.tanggal_mulai, w.tanggal_selesai,
              s.id AS sub_id, s.status AS sub_status, s.template_id, s.mitra_signed_at, s.mitra2_signed_at, s.rektor_signed_at,
              st.nama AS template_nama
         FROM workshops w
         LEFT JOIN certificate_submissions s ON s.workshop_id = w.id
         LEFT JOIN certificate_templates st ON st.id = s.template_id
        WHERE w.status = 'selesai' ${user.role === 'mitra' ? 'AND (w.partner_id = ? OR w.partner2_id = ?)' : ''}
        ORDER BY w.tanggal_selesai DESC, w.id DESC LIMIT 300`,
      user.role === 'mitra' ? [user.partnerId || -1, user.partnerId || -1] : []
    );
    // Satu template hanya untuk satu kegiatan: bila sudah terpakai, hanya kegiatan itu yang ditawarkan
    const pemakai = baru ? null : await this.kegiatanLainPemakai(t, 0);
    const hasil = [];
    for (const w of rows) {
      if (pemakai && Number(pemakai.id) !== Number(w.id)) continue;
      // Sertifikat yang sudah diterbitkan/ditandatangani tidak ditampilkan
      if (w.sub_status === 'diterbitkan' || w.mitra_signed_at || w.mitra2_signed_at || w.rektor_signed_at) continue;
      const sub = w.sub_id ? { status: w.sub_status, mitra_signed_at: w.mitra_signed_at, mitra2_signed_at: w.mitra2_signed_at, rektor_signed_at: w.rektor_signed_at } : null;
      const alasan = Number(w.template_id) === Number(t.id) && sub && sub.status !== 'draf' && sub.status !== 'ditolak-sekretariat' && sub.status !== 'menunggu-mitra'
        ? 'Sudah memakai template ini'
        : await this.alasanTidakBisaPakai(t, w, sub, user, pemakai);
      // Hanya kegiatan yang dapat dipilih yang ditampilkan
      if (alasan) continue;
      hasil.push({
        id: w.id, nama: w.nama, tanggal: formatTanggal(w.tanggal_mulai), bermitra: Boolean(w.partner_id),
        templateSaatIni: w.template_id ? (Number(w.template_id) === Number(t.id) ? 'Template ini' : (w.template_nama || 'Template lain')) : null,
        statusSertifikat: w.sub_status || null, bisa: !alasan, alasan: alasan || null,
      });
    }
    return hasil;
  }

  /**
   * Pakai template untuk satu/lebih kegiatan yang sudah selesai.
   *  - Humas, kegiatan UNAND   → template dipasang & langsung diajukan ke Sekretariat Rektor
   *  - Humas, kegiatan bermitra → template dikirim ke mitra (permintaan TTD masuk ke akun mitra)
   *  - Mitra                   → template instansi dipasang pada pengajuan kegiatannya
   * Hasil per kegiatan dikembalikan; satu kegagalan tidak membatalkan yang lain.
   */
  async pakaiTemplate(templateId, body, user) {
    const t = await this.getTemplate(templateId, user, { ubah: true });
    if (t.is_library) throw unprocessable('Template bawaan tidak dipakai dari sini');
    if (user.role === 'humas' && t.partner_id) throw forbidden();
    const ids = [...new Set((Array.isArray(body?.workshopIds) ? body.workshopIds : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
    if (!ids.length) throw badRequest('Pilih minimal satu kegiatan');
    if (ids.length > 1 && !t.is_library) throw badRequest('Satu template hanya dapat dipakai untuk satu kegiatan');
    const results = [];
    for (const wid of ids) {
      const [[w]] = await repo.db.query('SELECT id, nama, status, partner_id, partner2_id FROM workshops WHERE id = ?', [wid]);
      if (!w) { results.push({ workshopId: wid, ok: false, message: 'Kegiatan tidak ditemukan' }); continue; }
      let sub = await repo.submissionByWorkshop(w.id);
      const alasan = await this.alasanTidakBisaPakai(t, w, sub, user);
      if (alasan) { results.push({ workshopId: w.id, nama: w.nama, ok: false, message: alasan }); continue; }
      const baru = !sub;
      if (baru) sub = await repo.submission(await this.ensureSubmission(w.id, { userId: user.id, otomatis: false }));
      if (!sub) { results.push({ workshopId: w.id, nama: w.nama, ok: false, message: 'Pengajuan sertifikat belum dapat dibuat' }); continue; }
      const lama = sub.template_id;
      if (user.role === 'humas' && !w.partner_id) {
        await this.ajukanSubmission(sub, user, t);
      } else {
        await repo.updateRow('certificate_submissions', sub.id, { template_id: t.id, ...nomorTemplate(t) });
        await repo.updateRow('certificate_templates', t.id, user.role === 'humas' ? { status: 'dipakai', dikirim_mitra_at: new Date() } : { status: 'dipakai' });
        if (user.role === 'humas' && !baru) {
          for (const pid of partnersOf(w)) {
            await repo.notify({ role_code: 'mitra', partner_id: pid, judul: 'Template Sertifikat dari Humas',
              deskripsi: `${w.nama} — periksa template lalu bubuhkan tanda tangan pimpinan Anda`, link: `/mitra/tanda-tangan/${sub.id}` });
          }
        }
      }
      // Template lama kembali "dapat dipakai" bila tidak dipakai pengajuan lain
      if (lama && Number(lama) !== Number(t.id)) {
        await repo.db.query(
          `UPDATE certificate_templates SET status = 'dapat-dipakai'
            WHERE id = ? AND is_library = 0 AND status = 'dipakai' AND NOT EXISTS (SELECT 1 FROM certificate_submissions WHERE template_id = ? AND status <> 'draf')`,
          [lama, lama]
        );
      }
      await audit({ action: 'certificate.template_use', entity: 'certificate_template', entityId: t.id,
        description: `Template "${t.nama}" dipakai untuk sertifikat "${w.nama}"`, meta: { submissionId: sub.id, workshopId: w.id } });
      results.push({ workshopId: w.id, nama: w.nama, ok: true, submissionId: sub.id });
    }
    return { berhasil: results.filter((x) => x.ok).length, results, template: serializeTemplate(await repo.template(t.id, user.role === 'mitra' ? user.partnerId : null)) };
  }

  /** Pindahkan pengajuan UNAND (draf / ditolak) ke Sekretariat Rektor, opsional dengan template baru */
  async ajukanSubmission(sub, user, t = null) {
    const data = { status: 'menunggu-sekretariat', diajukan_oleh: user.id, diajukan_at: new Date(), tanggal_pengajuan: new Date() };
    if (t) {
      Object.assign(data, { template_id: t.id, ...nomorTemplate(t) });
      if (sub.template_id && sub.template_id !== t.id) {
        await repo.db.query(
          `UPDATE certificate_templates SET status = 'dapat-dipakai'
           WHERE id = ? AND status = 'dipakai' AND NOT EXISTS (SELECT 1 FROM certificate_submissions WHERE template_id = ? AND id <> ?)`,
          [sub.template_id, sub.template_id, sub.id]
        );
      }
    }
    if (!data.template_id && !sub.template_id) throw unprocessable('Pilih template sertifikat sebelum mengajukan');
    await repo.updateRow('certificate_submissions', sub.id, data);
    const tplId = data.template_id || sub.template_id;
    await repo.db.query("UPDATE certificate_templates SET status = 'dipakai' WHERE id = ? AND is_library = 0 AND status = 'dapat-dipakai'", [tplId]);
    const ulang = sub.status === 'ditolak-sekretariat';
    await repo.notify({
      role_code: 'sekretariat', judul: ulang ? 'Template Sertifikat Diajukan Ulang' : 'Template Sertifikat Diajukan',
      deskripsi: `${sub.workshop_nama} — periksa template, terima atau tolak dengan catatan`, link: `/sekretariat/sertifikat/${sub.id}`,
    });
    await audit({ action: 'certificate.submit', entity: 'certificate_submission', entityId: sub.id,
      description: `Humas ${ulang ? 'mengajukan ulang' : 'mengajukan'} template sertifikat "${sub.workshop_nama}" ke Sekretariat Rektor`, meta: { templateId: tplId } });
  }

  /**
   * Sekretariat Rektor menolak pengajuan template kegiatan UNAND beserta catatan.
   * Pengajuan kembali ke Humas; template bisa diedit lalu diajukan ulang.
   */
  async tolakSubmission(id, body, user) {
    const s = await this.getSubmissionRow(id, user);
    if (s.status !== 'menunggu-sekretariat') throw unprocessable('Hanya pengajuan yang sedang diperiksa Sekretariat yang dapat ditolak');
    if (s.perlu_mitra) throw unprocessable('Pengajuan kegiatan bersama mitra tidak dapat dikembalikan ke Humas');
    const catatan = String(body?.catatan || '').trim();
    if (catatan.length < 5) throw badRequest('Tuliskan catatan penolakan (minimal 5 karakter)');
    await repo.updateRow('certificate_submissions', s.id, { status: 'ditolak-sekretariat', catatan_tolak: catatan.slice(0, 500), ditolak_at: new Date(), ditolak_by: user.id });
    // Template kembali bisa diedit Humas
    if (s.template_id) {
      await repo.db.query("UPDATE certificate_templates SET status = 'dapat-dipakai' WHERE id = ? AND is_library = 0 AND status = 'dipakai'", [s.template_id]);
    }
    await repo.notify({
      role_code: 'humas', judul: 'Pengajuan Sertifikat Ditolak',
      deskripsi: `${s.workshop_nama} · Catatan: ${catatan}`.slice(0, 500), link: `/humas/template-sertifikat?q=${encodeURIComponent(s.workshop_nama)}`,
    });
    await audit({ action: 'certificate.reject', entity: 'certificate_submission', entityId: s.id,
      description: `Sekretariat menolak template sertifikat "${s.workshop_nama}"`, meta: { catatan } });
    return this.getSubmission(s.id, user);
  }

  /**
   * Sekretariat Rektor memeriksa draft: dapat mengganti template dan memberi catatan.
   * Tidak mengubah status TTE; menandai pengajuan sudah diverifikasi.
   */
  async verifySubmission(id, body, user) {
    const s = await this.getSubmissionRow(id, user);
    if (s.status === 'diterbitkan') throw unprocessable('Sertifikat sudah diterbitkan dan tidak dapat diubah');
    const data = { verified_at: new Date(), verified_by: user.id };
    // Template mengikuti kegiatan (satu template = satu kegiatan) — Sekretariat tidak dapat menggantinya
    if (body.templateId !== undefined && body.templateId !== null && Number(body.templateId) !== Number(s.template_id)) {
      throw unprocessable('Template mengikuti kegiatan dan tidak dapat diganti. Satu template hanya untuk satu kegiatan.');
    }
    if (body.catatan !== undefined) data.catatan = String(body.catatan).slice(0, 500) || null;
    if (body.nomorSk !== undefined) data.nomor_sk = String(body.nomorSk || '').trim().slice(0, 80) || null;
    Object.assign(data, numberingColumns(body));
    if (['siap-dikirim'].includes(s.status) && (data.template_id || data.nomor_format !== undefined)) throw unprocessable('Sertifikat sudah ditandatangani Rektor; template dan nomor tidak dapat diubah');
    await repo.updateRow('certificate_submissions', s.id, data);
    await audit({ action: 'certificate.verify', entity: 'certificate_submission', entityId: s.id, description: `Verifikasi draft "${s.workshop_nama}"${data.template_id ? ' · template diganti' : ''}`, meta: { templateId: data.template_id, catatan: data.catatan } });
    return this.getSubmission(s.id, user);
  }

  /** Tanda tangan elektronik oleh mitra atau rektor (diverifikasi dengan PIN) */
  async signSubmission(id, body, user) {
    const s = await this.getSubmissionRow(id, user);
    await authService.verifyPin(user.id, body.pin);
    const rawSignature = body.signature ? String(body.signature).slice(0, 2_000_000) : null;
    // Hash dokumen yang ditandatangani: isi pengajuan + template + gambar tanda tangan
    const docHash = hashDocument({ submission: s.id, workshop: s.workshop_id, nama: s.workshop_nama, nomorSk: s.nomor_sk, template: s.template_id, peran: user.role, signature: rawSignature || '' });
    if (body.stamp && !(rawSignature && rawSignature.startsWith('data:'))) throw badRequest('Stempel hanya dapat dipakai setelah tanda tangan dibuat atau diunggah');
    const signature = rawSignature && rawSignature.startsWith('data:') ? storage.saveDataUrl(rawSignature, 'signatures') : null;
    const stamp = simpanStempel(body.stamp);
    const posisi = JSON.stringify(normalizePosisiTtd(body.posisi));
    let data;
    if (user.role === 'mitra') {
      if (s.status !== 'menunggu-mitra') throw unprocessable('Pengajuan ini tidak sedang menunggu tanda tangan mitra');
      data = this.dataTtdMitra(s, user, signature, stamp, posisi, body);
      await this.notifyTtdMitra(s, user, data.status);
      await this.ingatPenandatangan(user.partnerId, data);
    } else {
      if (s.status !== 'menunggu-rektor') throw unprocessable('Pengajuan ini tidak sedang menunggu tanda tangan Rektor');
      data = { status: 'siap-dikirim', rektor_signed_at: new Date(), rektor_signed_by: user.id, rektor_signature: signature, rektor_stamp: stamp, rektor_ttd_posisi: posisi };
      await repo.notify({ role_code: 'sekretariat', judul: 'Sertifikat Ditandatangani Rektor', deskripsi: `${s.workshop_nama} — siap dikirim ke peserta`, link: `/sekretariat/sertifikat/${s.id}` });
    }
    await repo.updateRow('certificate_submissions', s.id, data);
    await audit({ action: 'certificate.sign', entity: 'certificate_submission', entityId: s.id, docHash,
      description: `TTE ${user.role === 'mitra' ? 'Mitra' : 'Rektor'} untuk "${s.workshop_nama}"${s.nomor_sk ? ` (SK ${s.nomor_sk})` : ''}`,
      meta: { statusSebelum: s.status, statusSesudah: data.status, workshopId: s.workshop_id } });
    return this.getSubmission(s.id, user);
  }

  /**
   * Sekretariat Rektor membubuhkan TTD Rektor ATAS NAMA Rektor (Rektor berhalangan & memberi mandat).
   * - hanya untuk pengajuan yang menunggu TTD Rektor
   * - wajib: gambar tanda tangan Rektor (PNG/JPG), pernyataan mandat, kata sandi akun Sekretariat
   * - penandatangan tetap Rektor (nama di sertifikat), namun tercatat siapa yang mewakili + dasar mandat
   *   (audit dengan hash dokumen, verifikasi publik, notifikasi ke Rektor)
   */
  async signWakilRektor(id, body, user) {
    const s = await this.getSubmissionRow(id, user);
    if (s.status !== 'menunggu-rektor') throw unprocessable('Pengajuan ini tidak sedang menunggu tanda tangan Rektor');
    if (body?.setuju !== true && body?.setuju !== 'true') throw badRequest('Centang pernyataan bahwa Rektor telah memberi mandat penandatanganan');
    const mandat = String(body?.mandat || '').trim().slice(0, 200);
    if (mandat.length < 5) throw badRequest('Tuliskan dasar mandat (mis. nomor surat kuasa / disposisi Rektor), minimal 5 karakter');
    const raw = body?.signature ? String(body.signature) : '';
    if (!/^data:image\/(png|jpeg|jpg);base64,/.test(raw)) throw badRequest('Unggah gambar tanda tangan Rektor (PNG atau JPG)');
    if (raw.length > 4_000_000) throw badRequest('Ukuran gambar tanda tangan terlalu besar (maksimal 3 MB)');
    await authService.verifyPassword(user.id, body.password);
    const [[rektor]] = await repo.db.query(
      "SELECT u.id, u.nama FROM users u JOIN roles r ON r.id = u.role_id WHERE r.code = 'rektor' ORDER BY u.status = 'Aktif' DESC, u.id LIMIT 1"
    );
    if (!rektor) throw unprocessable('Akun Rektor belum terdaftar');
    const stamp = simpanStempel(body.stamp);
    const signature = storage.saveDataUrl(raw, 'signatures');
    const docHash = hashDocument({ submission: s.id, workshop: s.workshop_id, nama: s.workshop_nama, nomorSk: s.nomor_sk, template: s.template_id, peran: 'rektor', diwakilkan: user.id, signature: raw });
    const data = {
      status: 'siap-dikirim', rektor_signed_at: new Date(), rektor_signed_by: rektor.id, rektor_signature: signature, rektor_stamp: stamp,
      rektor_ttd_posisi: JSON.stringify(normalizePosisiTtd(body.posisi)),
      rektor_diwakilkan_by: user.id, rektor_mandat: mandat,
    };
    await repo.updateRow('certificate_submissions', s.id, data);
    await audit({ action: 'certificate.sign_wakil', entity: 'certificate_submission', entityId: s.id, docHash,
      description: `TTE Rektor a.n. ${rektor.nama} dibubuhkan Sekretariat (${user.nama || user.email}) untuk "${s.workshop_nama}" · Mandat: ${mandat}`.slice(0, 500),
      meta: { statusSebelum: s.status, statusSesudah: data.status, workshopId: s.workshop_id, rektorId: rektor.id, mandat } });
    await repo.notify({ user_id: rektor.id, judul: 'TTD Anda Dibubuhkan Sekretariat', deskripsi: `${s.workshop_nama} — ditandatangani a.n. Rektor · Mandat: ${mandat}`.slice(0, 500), link: `/rektor/riwayat/${s.id}` });
    return this.getSubmission(s.id, user);
  }

  /**
   * Kolom tanda tangan pimpinan mitra (mitra 1 → mitra_*, mitra 2 → mitra2_*).
   * Pengajuan lanjut bila seluruh mitra sudah menandatangani:
   *  - alur lama (perlu Rektor) → Sekretariat
   *  - kegiatan bermitra (terbit oleh mitra) → siap diterbitkan mitra
   */
  dataTtdMitra(s, user, signature, stamp, posisi = null, body = {}) {
    const slot = partnerSlot(s, user.partnerId);
    if (!slot) throw forbidden();
    const p = slot === 1 ? 'mitra' : 'mitra2';
    if (s[`${p}_signed_at`]) throw unprocessable('Pimpinan instansi Anda sudah menandatangani sertifikat ini');
    const { nama, jabatan } = this.bacaPenandatangan(s, slot, body);
    const lengkap = (slot === 1 || s.mitra_signed_at) && (!s.partner2_id || slot === 2 || s.mitra2_signed_at);
    const status = !lengkap ? 'menunggu-mitra' : s.perlu_rektor ? 'menunggu-sekretariat' : 'siap-dikirim';
    return { status, [`${p}_signed_at`]: new Date(), [`${p}_signed_by`]: user.id, [`${p}_ttd_nama`]: nama, [`${p}_ttd_jabatan`]: jabatan, [`${p}_signature`]: signature, [`${p}_stamp`]: stamp, [`${p}_ttd_posisi`]: posisi || JSON.stringify(normalizePosisiTtd(null)) };
  }

  /**
   * Nama & jabatan penandatangan yang dicetak di sertifikat — diisi mitra saat tanda tangan
   * (bukan nama akun mitra / nama peserta). Kosong → pakai isian terakhir instansi.
   */
  bacaPenandatangan(s, slot, body = {}) {
    const rapikan = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
    const pre = slot === 1 ? 'partner' : 'partner2';
    const nama = rapikan(body.namaPenandatangan) || rapikan(s[`${pre}_ttd_nama`]);
    const jabatan = rapikan(body.jabatanPenandatangan) || rapikan(s[`${pre}_ttd_jabatan`]) || `Pimpinan ${s[`${pre}_nama`] || 'Mitra'}`;
    if (!nama) throw badRequest('Nama penandatangan wajib diisi');
    if (nama.length < 3 || nama.length > 150) throw badRequest('Nama penandatangan harus 3–150 karakter');
    if (jabatan.length < 3 || jabatan.length > 150) throw badRequest('Jabatan penandatangan harus 3–150 karakter');
    return { nama, jabatan };
  }

  /** Isian penandatangan diingat per instansi untuk tanda tangan berikutnya */
  async ingatPenandatangan(partnerId, data) {
    const nama = data.mitra_ttd_nama || data.mitra2_ttd_nama;
    const jabatan = data.mitra_ttd_jabatan || data.mitra2_ttd_jabatan;
    if (partnerId && nama) await repo.db.query('UPDATE partners SET ttd_nama = ?, ttd_jabatan = ? WHERE id = ?', [nama, jabatan, partnerId]);
  }

  async notifyTtdMitra(s, user, status) {
    if (status === 'menunggu-sekretariat') {
      await repo.notify({ role_code: 'sekretariat', judul: 'Sertifikat Ditandatangani Mitra', deskripsi: `${s.workshop_nama} — periksa lalu teruskan ke Rektor`, link: `/sekretariat/sertifikat/${s.id}` });
    } else if (status === 'siap-dikirim') {
      for (const pid of partnersOf(s)) {
        await repo.notify({ role_code: 'mitra', partner_id: pid, judul: 'Sertifikat Siap Diterbitkan', deskripsi: `${s.workshop_nama} — seluruh pimpinan mitra sudah menandatangani, terbitkan ke peserta`, link: `/mitra/tanda-tangan/${s.id}` });
      }
    } else {
      for (const pid of partnersOf(s).filter((x) => x !== user.partnerId)) {
        await repo.notify({ role_code: 'mitra', partner_id: pid, judul: 'Menunggu Tanda Tangan Pimpinan Anda', deskripsi: `${s.workshop_nama} — mitra lain sudah menandatangani sertifikat`, link: `/mitra/tanda-tangan/${s.id}` });
      }
    }
  }

  /**
   * TTE massal: PIN diverifikasi SEKALI, gambar tanda tangan & stempel disimpan sekali,
   * lalu dibubuhkan ke setiap pengajuan yang menunggu tanda tangan peran ini.
   * Hasil per pengajuan dikembalikan (berhasil / alasan gagal) — satu kegagalan tidak membatalkan yang lain.
   */
  async signBatch(body, user) {
    const ids = [...new Set((Array.isArray(body?.ids) ? body.ids : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
    if (!ids.length) throw badRequest('Pilih minimal satu pengajuan untuk ditandatangani');
    if (ids.length > 50) throw badRequest('Maksimal 50 pengajuan sekali tanda tangan');
    await authService.verifyPin(user.id, body.pin);
    const rawSignature = body.signature ? String(body.signature).slice(0, 2_000_000) : null;
    if (body.stamp && !(rawSignature && rawSignature.startsWith('data:'))) throw badRequest('Stempel hanya dapat dipakai setelah tanda tangan dibuat atau diunggah');
    const signature = rawSignature && rawSignature.startsWith('data:') ? storage.saveDataUrl(rawSignature, 'signatures') : null;
    const stamp = simpanStempel(body.stamp);
    const posisi = JSON.stringify(normalizePosisiTtd(body.posisi));
    const menunggu = user.role === 'mitra' ? 'menunggu-mitra' : 'menunggu-rektor';
    const results = [];
    for (const id of ids) {
      try {
        const s = await this.getSubmissionRow(id, user);
        if (s.status !== menunggu) throw unprocessable(user.role === 'mitra' ? 'Tidak sedang menunggu tanda tangan mitra' : 'Tidak sedang menunggu tanda tangan Rektor');
        const docHash = hashDocument({ submission: s.id, workshop: s.workshop_id, nama: s.workshop_nama, nomorSk: s.nomor_sk, template: s.template_id, peran: user.role, signature: rawSignature || '' });
        const data = user.role === 'mitra'
          ? this.dataTtdMitra(s, user, signature, stamp, posisi, body)
          : { status: 'siap-dikirim', rektor_signed_at: new Date(), rektor_signed_by: user.id, rektor_signature: signature, rektor_stamp: stamp, rektor_ttd_posisi: posisi };
        if (user.role === 'mitra') { await this.notifyTtdMitra(s, user, data.status); await this.ingatPenandatangan(user.partnerId, data); }
        await repo.updateRow('certificate_submissions', s.id, data);
        await audit({ action: 'certificate.sign', entity: 'certificate_submission', entityId: s.id, docHash,
          description: `TTE ${user.role === 'mitra' ? 'Mitra' : 'Rektor'} (massal) untuk "${s.workshop_nama}"${s.nomor_sk ? ` (SK ${s.nomor_sk})` : ''}`,
          meta: { statusSebelum: s.status, statusSesudah: data.status, workshopId: s.workshop_id, massal: true } });
        results.push({ id: s.id, kegiatan: s.workshop_nama, ok: true });
      } catch (err) {
        results.push({ id, ok: false, message: err.message });
      }
    }
    const berhasil = results.filter((r) => r.ok);
    // Notifikasi TTE mitra sudah dikirim per pengajuan (Sekretariat / mitra lain / siap terbit)
    if (berhasil.length && user.role !== 'mitra') {
      await repo.notify({
        role_code: 'sekretariat',
        judul: user.role === 'mitra' ? 'Sertifikat Ditandatangani Mitra' : 'Sertifikat Ditandatangani Rektor',
        deskripsi: `${berhasil.length} pengajuan ${user.role === 'mitra' ? 'siap diperiksa lalu diteruskan ke Rektor' : 'siap dikirim ke peserta'}`,
        link: berhasil.length === 1 ? `/sekretariat/sertifikat/${berhasil[0].id}` : '/sekretariat/sertifikat',
      });
    }
    return { berhasil: berhasil.length, gagal: results.length - berhasil.length, results };
  }

  /** Sekretariat Rektor meneruskan pengajuan ke Rektor (setelah memeriksa & mengisi nomor sertifikat) */
  async forwardSubmission(id, body, user) {
    if (body?.nomorFormat !== undefined && !String(body.nomorFormat || '').trim()) {
      throw badRequest('Isi nomor sertifikat terlebih dahulu sebelum meneruskan ke Rektor');
    }
    if (body && Object.keys(body).length) await this.verifySubmission(id, body, user);
    const s = await this.getSubmissionRow(id, user);
    if (s.status !== 'menunggu-sekretariat') {
      throw unprocessable({
        'menunggu-mitra': 'Pengajuan masih menunggu tanda tangan Mitra',
        draf: 'Template belum diajukan Humas',
        'ditolak-sekretariat': 'Pengajuan ditolak dan menunggu perbaikan Humas',
      }[s.status] || 'Pengajuan ini sudah diteruskan');
    }
    if (!String(s.nomor_format || '').trim()) {
      throw badRequest('Isi nomor sertifikat terlebih dahulu sebelum meneruskan ke Rektor');
    }
    const next = s.perlu_rektor ? 'menunggu-rektor' : 'siap-dikirim';
    await repo.updateRow('certificate_submissions', s.id, { status: next, diteruskan_at: new Date(), diteruskan_by: user.id, verified_at: s.verified_at || new Date(), verified_by: s.verified_by || user.id });
    if (next === 'menunggu-rektor') await repo.notify({ role_code: 'rektor', judul: 'Sertifikat Menunggu Tanda Tangan', deskripsi: s.workshop_nama, link: `/rektor/pengajuan/${s.id}` });
    await audit({ action: 'certificate.forward', entity: 'certificate_submission', entityId: s.id, description: `Sekretariat meneruskan "${s.workshop_nama}" ke ${next === 'menunggu-rektor' ? 'Rektor' : 'pengiriman'}` });
    return this.getSubmission(s.id, user);
  }

  /**
   * Mengirim sertifikat yang sudah ditandatangani ke seluruh peserta:
   * Sekretariat Rektor (alur dengan Rektor) atau mitra penyelenggara (sertifikat terbit oleh mitra).
   */
  async sendSubmission(id, user) {
    const s = await this.getSubmissionRow(id, user);
    if (user.role === 'mitra' && !terbitOlehMitra(s)) throw forbidden('Sertifikat ini dikirim oleh Sekretariat Rektor');
    if (user.role === 'sekretariat' && terbitOlehMitra(s)) throw forbidden('Sertifikat kegiatan ini diterbitkan oleh mitra penyelenggara');
    if (s.status !== 'siap-dikirim') {
      throw unprocessable(s.status === 'diterbitkan' ? 'Sertifikat sudah dikirim'
        : terbitOlehMitra(s) ? 'Sertifikat belum ditandatangani pimpinan seluruh mitra' : 'Sertifikat belum ditandatangani Rektor');
    }
    await repo.updateRow('certificate_submissions', s.id, { status: 'diterbitkan', dikirim_at: new Date(), dikirim_by: user.id });
    const n = await this.issueCertificates(s.id);
    await audit({ action: 'certificate.send', entity: 'certificate_submission', entityId: s.id, description: `${user.role === 'mitra' ? 'Mitra' : 'Sekretariat'} mengirim ${n} sertifikat "${s.workshop_nama}" ke peserta` });
    return this.getSubmission(s.id, user);
  }

  /** Menerbitkan sertifikat individual untuk setiap peserta yang hadir valid */
  async issueCertificates(submissionId) {
    const s = await repo.submission(submissionId);
    const attendees = await repo.attendeesOf(s.workshop_id);
    const end = toISODate(s.tanggal_selesai);
    const year = end.slice(0, 4);
    const month = ROMAN[Number(end.slice(5, 7)) - 1];
    const today = toISODate(new Date());
    // Nomor urut melanjutkan sertifikat yang sudah ada untuk kegiatan ini, sehingga
    // penerbitan susulan (peserta yang diverifikasi belakangan) tidak bentrok.
    const [[{ issued }]] = await repo.db.query('SELECT COUNT(*) AS issued FROM certificates WHERE workshop_id = ?', [s.workshop_id]);
    let seqNo = Number(issued);
    let n = 0;
    const width = Math.max(3, String((s.nomor_awal || 1) + attendees.length).length);
    const nomorFor = (urutan) => {
      const fmt = s.nomor_format && String(s.nomor_format).trim();
      if (fmt && s.nomor_mode === 'sama') return fmt; // satu nomor untuk semua peserta
      const num = String((s.nomor_awal || 1) - 1 + urutan).padStart(width, '0');
      if (fmt) return fmt.includes('{n}') ? fmt.replace('{n}', num) : `${fmt}${num}`;
      // Format bawaan bila belum diisi
      const seq = `${String(s.workshop_id).padStart(3, '0')}${String(urutan).padStart(3, '0')}`;
      return s.sumber === 'Mitra' ? `SRT-M${s.partner_id}-${year}-${seq}` : `${seq}/UN16/WS/${month}/${year}`;
    };
    for (const a of attendees) {
      if (a.nomor) continue;
      seqNo += 1;
      await repo.insert('certificates', {
        code: `cert-${s.workshop_id}-${a.user_id}`, workshop_id: s.workshop_id, user_id: a.user_id, nomor: nomorFor(seqNo),
        nama_penerima: a.nama, jenis: s.jenis, issued_at: today,
      });
      n += 1;
      await repo.notify({ user_id: a.user_id, judul: 'Sertifikat sudah bisa diunduh', deskripsi: `Sertifikat ${s.workshop_nama} telah terbit — unduh dari halaman Sertifikat`, link: `/peserta/sertifikat/cert-${s.workshop_id}-${a.user_id}` });
    }
    if (s.template_id) await repo.updateRow('certificate_templates', s.template_id, { status: 'diterbitkan' });
    await audit({ action: 'certificate.issue', entity: 'certificate_submission', entityId: s.id, description: `${n} sertifikat "${s.workshop_nama}" diterbitkan`, meta: { jumlah: n } });
    return n;
  }

  /**
   * Penerbitan susulan: dipanggil setelah kehadiran peserta divalidasi. Bila
   * sertifikat kegiatan sudah diterbitkan, peserta yang baru hadir valid ikut
   * mendapat sertifikat. Mengembalikan jumlah sertifikat baru.
   */
  async issueLateCertificates(workshopId) {
    const sub = await repo.submissionByWorkshop(workshopId);
    if (!sub || sub.status !== 'diterbitkan') return 0;
    return this.issueCertificates(sub.id);
  }

  // ════════════════ SERTIFIKAT PESERTA ════════════════

  async myCertificates(user) {
    return (await repo.certificatesOfUser(user.id)).map(serializeCertificate);
  }

  async verifyCertificate(nomor) {
    const c = await repo.certificateByCode(nomor);
    if (!c) throw notFound('Nomor sertifikat tidak terdaftar');
    const sub = await this.submissionWithSigners(c.workshop_id);
    return {
      valid: true, ...serializeCertificate(c), namaKegiatan: c.workshop_nama,
      tanggalKegiatan: c.tanggal_selesai && c.tanggal_selesai !== c.tanggal_mulai ? `${formatTanggal(c.tanggal_mulai)} – ${formatTanggal(c.tanggal_selesai)}` : formatTanggal(c.tanggal_mulai),
      kodeKeaslian: authenticityCode(c),
      dipakaiBersama: Number((await repo.db.query('SELECT COUNT(*) AS n FROM certificates WHERE nomor = ?', [c.nomor]))[0][0].n),
      penandatangan: [
        sub?.mitra_signed_at ? { peran: sub.mitra_jabatan || `Pimpinan ${c.partner_nama || 'Mitra'}`, nama: sub.mitra_signer, waktu: sub.mitra_signed_at } : null,
        sub?.mitra2_signed_at ? { peran: sub.mitra2_jabatan || `Pimpinan ${c.partner2_nama || 'Mitra'}`, nama: sub.mitra2_signer, waktu: sub.mitra2_signed_at } : null,
        sub?.rektor_signed_at ? { peran: 'Rektor Universitas Andalas', nama: sub.rektor_signer, waktu: sub.rektor_signed_at, ...(sub.rektor_diwakilkan_by ? { diwakilkan: `Dibubuhkan a.n. Rektor oleh Sekretariat Rektor${sub.rektor_wakil ? ` (${sub.rektor_wakil})` : ''}` } : {}) } : null,
      ].filter(Boolean),
    };
  }

  async submissionWithSigners(workshopId) {
    const row = await repo.submissionByWorkshop(workshopId);
    return row ? repo.submission(row.id) : null;
  }

  /** Isi berkas template yang diunggah (Buffer) — null untuk desain pustaka / template tanpa berkas */
  async templateBuffer(templateId) {
    if (!templateId) return { buf: null, layout: null };
    const [[t]] = await repo.db.query('SELECT berkas_data, is_library, tata_letak FROM certificate_templates WHERE id = ?', [templateId]);
    if (!t || t.is_library || !t.berkas_data) return { buf: null, layout: null };
    return { buf: storage.readBuffer(t.berkas_data), layout: t.tata_letak };
  }

  /**
   * Pratinjau sertifikat sebuah pengajuan — memakai template, penomoran, tanda tangan & stempel
   * yang SAMA dengan sertifikat yang nanti terbit. Parameter query (templateId, nomorMode,
   * nomorFormat, nomorAwal) dipakai untuk pratinjau perubahan yang belum disimpan.
   */
  async previewSubmission(id, query, user) {
    const s = await this.getSubmissionRow(id, user);
    let templateId = s.template_id;
    if (query.templateId) {
      const t = await this.getTemplate(Number(query.templateId), user);
      if (t.partner_id && !isPartnerOf(s, t.partner_id)) throw badRequest('Template mitra lain tidak dapat dipakai');
      templateId = t.id;
    }
    const numbering = {
      ...s,
      nomor_mode: query.nomorMode || s.nomor_mode,
      nomor_format: query.nomorFormat !== undefined ? query.nomorFormat : s.nomor_format,
      nomor_awal: query.nomorAwal || s.nomor_awal,
    };
    const c = {
      code: 'PRATINJAU', nomor: contohNomor(numbering, s.jumlah_hadir), nama_penerima: s.penerima_contoh || 'Nama Peserta', gelar: '',
      workshop_id: s.workshop_id, workshop_nama: s.workshop_nama, jenis: s.jenis, sumber: s.sumber, partner_nama: s.partner_nama, partner2_nama: s.partner2_nama,
      penyelenggara: s.penyelenggara, tanggal_mulai: s.tanggal_mulai, tanggal_selesai: s.tanggal_selesai, issued_at: toISODate(new Date()),
    };
    const tpl = await this.templateBuffer(templateId);
    return buildCertificatePdf(c, s, tpl.buf, tpl.layout);
  }

  /** Pratinjau sebuah template dengan data contoh (halaman Template Humas & Mitra) */
  async previewTemplate(id, user) {
    const t = await this.getTemplate(id, user);
    const today = toISODate(new Date());
    const sumber = t.partner_id ? 'Mitra' : 'UNAND';
    const c = {
      code: 'PRATINJAU', nama_penerima: 'Nama Peserta', gelar: '', workshop_id: t.workshop_id || 0,
      workshop_nama: t.workshop_nama || 'Nama Kegiatan', jenis: 'Workshop', sumber, partner_nama: t.penerbit, penyelenggara: t.penerbit,
      tanggal_mulai: today, tanggal_selesai: today, issued_at: today,
    };
    c.nomor = contohNomor({ ...t, sumber, tanggal_selesai: today, workshop_id: c.workshop_id });
    return buildCertificatePdf(c, null, t.is_library ? null : storage.readBuffer(t.berkas_data), t.tata_letak);
  }

  /**
   * Pratinjau DRAF dari form template (sebelum disimpan): berkas baru (data URL) atau berkas
   * template yang sudah ada + tata letak yang sedang diatur. Data peserta berupa contoh.
   */
  async previewDraft(body, user) {
    let buf = null;
    let penerbit = user.role === 'mitra' ? null : 'UNAND';
    if (body.berkas) {
      const parsed = storage.parseDataUrl(String(body.berkas));
      if (!parsed || !/^(application\/pdf|image\/(png|jpeg))$/.test(parsed.mime)) throw badRequest('Berkas template harus PDF, PNG, atau JPG');
      if (parsed.buffer.length > MAX_FILE) throw badRequest('Ukuran berkas template maksimal 5 MB');
      buf = parsed.buffer;
    } else if (body.templateId) {
      const t = await this.getTemplate(Number(body.templateId), user);
      buf = t.is_library ? null : storage.readBuffer(t.berkas_data);
      penerbit = t.penerbit;
    }
    if (!buf) throw badRequest('Pilih berkas template terlebih dahulu');
    if (!penerbit && user.partnerId) {
      const [[p]] = await repo.db.query('SELECT nama FROM partners WHERE id = ?', [user.partnerId]);
      penerbit = p?.nama || 'Mitra';
    }
    const today = toISODate(new Date());
    const sumber = user.role === 'mitra' ? 'Mitra' : 'UNAND';
    const c = {
      code: 'PRATINJAU', nama_penerima: 'Nama Peserta', gelar: '', workshop_id: 0,
      workshop_nama: String(body.kegiatan || 'Nama Kegiatan').slice(0, 200), jenis: 'Workshop', sumber,
      partner_nama: penerbit, penyelenggara: penerbit, tanggal_mulai: today, tanggal_selesai: today, issued_at: today,
    };
    c.nomor = contohNomor({ nomor_mode: body.nomorMode, nomor_format: body.nomorFormat, nomor_awal: body.nomorAwal, sumber, tanggal_selesai: today, workshop_id: 0 });
    return buildCertificatePdf(c, null, buf, body.tataLetak || null);
  }

  /** PDF sertifikat resmi (dibuat server, dengan QR verifikasi) */
  /** opts.prefetch: salinan offline otomatis aplikasi mobile — tidak dihitung sebagai "sudah diunduh" */
  async certificatePdf(code, user, opts = {}) {
    const c = await repo.certificateByCode(code);
    if (!c) throw notFound('Sertifikat tidak ditemukan');
    const allowed = c.user_id === user.id
      || ['humas', 'sekretariat', 'rektor'].includes(user.role)
      || (user.role === 'mitra' && isPartnerOf(c, user.partnerId));
    if (!allowed) throw forbidden('Anda tidak berhak mengunduh sertifikat ini');
    const sub = await this.submissionWithSigners(c.workshop_id);
    // Berkas template yang diunggah Humas/Mitra menjadi latar sertifikat (bukan desain bawaan)
    const tpl = await this.templateBuffer(sub?.template_id);
    const buffer = await buildCertificatePdf(c, sub, tpl.buf, tpl.layout);
    // Unduhan pertama oleh peserta pemilik dicatat (panitia dapat mengirim ulang ke yang belum mengunduh)
    if (c.user_id === user.id && !c.diunduh_at && !opts.prefetch) await repo.db.query('UPDATE certificates SET diunduh_at = NOW() WHERE id = ? AND diunduh_at IS NULL', [c.id]);
    const safe = String(c.nomor).replace(/[^\w.-]+/g, '-');
    return { buffer, filename: `Sertifikat-${safe}.pdf` };
  }

  // ════════════════ SERTIFIKAT PER KEGIATAN (panitia) ════════════════

  /** Kegiatan yang sertifikatnya boleh dikelola: Humas/Sekretariat/Rektor semua, mitra hanya instansinya */
  async kegiatanSertifikat(workshopId, user) {
    const w = await workshopsService.getRow(workshopId, user);
    const [rows] = await repo.db.query(
      `SELECT c.*, w.nama AS workshop_nama, w.slug, w.sumber, w.penyelenggara, w.tanggal_mulai, w.tanggal_selesai,
              w.partner_id, w.partner2_id, u.email
         FROM certificates c JOIN workshops w ON w.id = c.workshop_id JOIN users u ON u.id = c.user_id
        WHERE c.workshop_id = ? ORDER BY c.nomor`,
      [w.id]
    );
    return { w, rows };
  }

  /** Daftar sertifikat terbit sebuah kegiatan + status unduhan peserta */
  async daftarSertifikatKegiatan(workshopId, user) {
    const { w, rows } = await this.kegiatanSertifikat(workshopId, user);
    const items = rows.map((c) => ({
      id: c.id, code: c.code, nomor: c.nomor, nama: c.nama_penerima, email: c.email,
      terbit: formatTanggal(c.issued_at),
      diunduh: Boolean(c.diunduh_at),
      diunduhAt: c.diunduh_at ? toISODate(c.diunduh_at) : null,
      dikirimUlangAt: c.dikirim_ulang_at ? new Date(c.dikirim_ulang_at).toISOString() : null,
    }));
    return {
      workshopId: w.id, nama: w.nama,
      total: items.length, diunduh: items.filter((x) => x.diunduh).length,
      belumDiunduh: items.filter((x) => !x.diunduh).length,
      items,
    };
  }

  /**
   * Seluruh sertifikat terbit sebuah kegiatan dalam satu berkas ZIP (PDF sama persis dengan unduhan peserta).
   * Opsional { bagian, per }: hanya bagian ke-`bagian` (mulai 1) berisi `per` sertifikat, agar tiap
   * permintaan selesai di bawah batas waktu hosting (mis. shared hosting ±120 dtk).
   */
  async zipSertifikatKegiatan(workshopId, user, { bagian, per } = {}) {
    const { w, rows: semua } = await this.kegiatanSertifikat(workshopId, user);
    if (!semua.length) throw unprocessable('Belum ada sertifikat yang terbit untuk kegiatan ini');
    const ukuran = Math.min(Math.max(parseInt(per, 10) || 0, 0), 500);
    const totalBagian = ukuran ? Math.ceil(semua.length / ukuran) : 1;
    const ke = ukuran ? parseInt(bagian, 10) || 1 : 1;
    if (ke < 1 || ke > totalBagian) throw unprocessable(`Bagian ${bagian} tidak ada (total ${totalBagian} bagian)`);
    const rows = ukuran ? semua.slice((ke - 1) * ukuran, ke * ukuran) : semua;
    const sub = await this.submissionWithSigners(w.id);
    const tpl = await this.templateBuffer(sub?.template_id);
    const { buildZip } = require('../../utils/zip.util');
    const bersih = (x) => String(x || '').normalize('NFKD').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_');
    const dipakai = new Set();
    const files = [];
    for (const c of rows) {
      const data = await buildCertificatePdf(c, sub, tpl.buf, tpl.layout);
      let name = `${bersih(c.nama_penerima) || 'Peserta'}_${bersih(c.nomor)}`.slice(0, 120);
      for (let i = 2; dipakai.has(name.toLowerCase()); i += 1) name = `${name}_${i}`;
      dipakai.add(name.toLowerCase());
      files.push({ name: `${name}.pdf`, data });
    }
    const label = totalBagian > 1 ? ` bagian ${ke}/${totalBagian}` : '';
    await audit({ action: 'certificate.download_zip', entity: 'workshop', entityId: w.id, user,
      description: `Mengunduh ${files.length} sertifikat "${w.nama}" (ZIP${label})` });
    const akhiran = totalBagian > 1 ? `_bagian-${ke}-dari-${totalBagian}` : '';
    return { buffer: buildZip(files), filename: `Sertifikat_${bersih(w.nama).slice(0, 80) || w.id}${akhiran}.zip`, jumlah: files.length, totalBagian };
  }

  /**
   * Kirim ulang pemberitahuan sertifikat (notifikasi + email) ke peserta.
   * Bawaan: hanya yang BELUM mengunduh; `semua: true` untuk seluruh penerima; `ids` untuk peserta tertentu.
   * Peserta yang baru dikirimi ulang < 1 jam lalu dilewati agar tidak membanjiri kotak masuk.
   */
  async kirimUlangSertifikat(workshopId, body, user) {
    if (user.role === 'rektor') throw forbidden('Kirim ulang dilakukan panitia (Humas, Sekretariat, atau mitra penyelenggara)');
    const { w, rows } = await this.kegiatanSertifikat(workshopId, user);
    if (!rows.length) throw unprocessable('Belum ada sertifikat yang terbit untuk kegiatan ini');
    const ids = Array.isArray(body?.ids) ? new Set(body.ids.map(Number)) : null;
    const sasaran = rows.filter((c) => (ids ? ids.has(c.id) : (body?.semua ? true : !c.diunduh_at)));
    const jedaMs = 60 * 60 * 1000;
    const kirim = sasaran.filter((c) => !c.dikirim_ulang_at || Date.now() - new Date(c.dikirim_ulang_at).getTime() >= jedaMs);
    for (const c of kirim) {
      await repo.notify({
        user_id: c.user_id, judul: 'Pengingat: sertifikat Anda sudah terbit',
        deskripsi: `Sertifikat ${w.nama} (No. ${c.nomor}) sudah dapat diunduh dari halaman Sertifikat.`, link: `/peserta/sertifikat/${c.code}`,
      });
    }
    if (kirim.length) await repo.db.query('UPDATE certificates SET dikirim_ulang_at = NOW() WHERE id IN (?)', [kirim.map((c) => c.id)]);
    await audit({ action: 'certificate.resend', entity: 'workshop', entityId: w.id, user,
      description: `Mengirim ulang pemberitahuan ${kirim.length} sertifikat "${w.nama}"`, meta: { dikirim: kirim.length, dilewati: sasaran.length - kirim.length } });
    return { dikirim: kirim.length, dilewati: sasaran.length - kirim.length };
  }
}

module.exports = new CertificatesService();
