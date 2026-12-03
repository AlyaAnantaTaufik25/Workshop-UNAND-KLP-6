const repo = require('./certificates.repository');
const authService = require('../auth/auth.service');
const workshopsService = require('../workshops/workshops.service');
const storage = require('../../services/storage.service');
const { normalizeLayout } = require('../../services/certificateLayout');
const { buildCertificatePdf, authenticityCode } = require('../../services/certificatePdf.service');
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
  return data;
}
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
    // Template Humas yang dikirim ke mitra penyelenggara: mitra boleh melihat (tidak mengubah)
    const dariHumas = !t.partner_id && t.workshop_id && isPartnerOf({ partner_id: t.workshop_partner_id, partner2_id: t.workshop_partner2_id }, user.partnerId);
    if (user.role === 'mitra' && dariHumas) {
      if (ubah) throw forbidden('Template ini dibuat Humas; instansi Anda cukup menandatangani');
      return t;
    }
    if (user.role === 'mitra' && t.partner_id !== user.partnerId) {
      // Mitra pendamping boleh melihat template yang diunggah mitra lain untuk kegiatan bersama, tidak mengubahnya
      const pendamping = t.partner_id && isPartnerOf({ partner_id: t.workshop_partner_id, partner2_id: t.workshop_partner2_id }, user.partnerId);
      if (ubah || !pendamping) throw forbidden(pendamping ? 'Template ini diunggah oleh mitra lain; instansi Anda cukup menandatangani' : undefined);
    }
    return t;
  }

  /**
   * Satu kegiatan bermitra hanya memakai satu template mitra (mencegah duplikasi dan
   * menjaga mitra kedua cukup menandatangani). Kegiatan yang sertifikatnya sudah terbit
   * juga tidak dapat dikaitkan ke template baru.
   */
  async pastikanTemplateMitraBebas(workshopId, user, kecualiTemplateId = null) {
    if (user.role !== 'mitra' || !workshopId) return;
    const [[w]] = await repo.db.query('SELECT id, partner_id, partner2_id FROM workshops WHERE id = ?', [workshopId]);
    if (!w) throw notFound('Kegiatan terkait tidak ditemukan');
    if (!isPartnerOf(w, user.partnerId)) throw forbidden('Kegiatan terkait bukan milik instansi Anda');
    const [[sub]] = await repo.db.query('SELECT status FROM certificate_submissions WHERE workshop_id = ? LIMIT 1', [workshopId]);
    if (sub && sub.status === 'diterbitkan') {
      throw unprocessable('Sertifikat kegiatan ini sudah diterbitkan dan tidak dapat dikaitkan dengan template baru.');
    }
    const [[lain]] = await repo.db.query(
      `SELECT t.id, t.nama AS template_nama, t.partner_id, p.nama AS partner_nama
       FROM certificate_templates t LEFT JOIN partners p ON p.id = t.partner_id
       WHERE t.workshop_id = ? AND t.partner_id IS NOT NULL AND t.id <> ? LIMIT 1`,
      [workshopId, kecualiTemplateId || 0]
    );
    if (lain) {
      if (lain.partner_id === user.partnerId) {
        throw unprocessable(`Kegiatan ini sudah memiliki template sertifikat ("${lain.template_nama}"). Edit atau hapus template yang ada agar tidak duplikat.`);
      }
      throw unprocessable(`Template sertifikat kegiatan ini sudah diunggah oleh ${lain.partner_nama || 'mitra lain'}. Instansi Anda cukup menandatangani sertifikatnya.`);
    }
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
    Object.assign(data, numberingColumns(body));
    if (body.workshopId !== undefined) data.workshop_id = body.workshopId || null;
    else if (body.kegiatanTerkait !== undefined) {
      const w = body.kegiatanTerkait ? await repo.workshopByName(body.kegiatanTerkait) : null;
      data.workshop_id = w ? w.id : null;
    }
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
    await this.pastikanTemplateMitraBebas(data.workshop_id, user);
    if (!data.penerbit) data.penerbit = 'UNAND';
    const id = await repo.insert('certificate_templates', data);
    await this.attachTemplate(await repo.template(id));
    return serializeTemplate(await repo.template(id));
  }

  async updateTemplate(id, body, user) {
    const t = await this.getTemplate(id, user, { ubah: true });
    if (t.status === 'diterbitkan' || t.sudah_ditandatangani) {
      throw unprocessable('Template yang sudah ditandatangani atau diterbitkan tidak dapat diubah');
    }
    const cols = await this.templateColumns(body, user);
    if (cols.workshop_id) await this.pastikanTemplateMitraBebas(cols.workshop_id, user, t.id);
    if (cols.workshop_id !== undefined && cols.workshop_id !== t.workshop_id) {
      const [lib] = await repo.db.query('SELECT id FROM certificate_templates WHERE is_library = 1 ORDER BY id LIMIT 1');
      await repo.db.query(
        `UPDATE certificate_submissions SET template_id = ?
         WHERE template_id = ? AND status IN (${STATUS_BELUM_DITERUSKAN.map(() => '?').join(', ')})
           AND mitra_signed_at IS NULL AND mitra2_signed_at IS NULL AND rektor_signed_at IS NULL`,
        [lib[0]?.id || null, id, ...STATUS_BELUM_DITERUSKAN]
      );
      if (cols.status === undefined) cols.status = 'dapat-dipakai';
    }
    await repo.updateRow('certificate_templates', id, cols);
    // Penomoran template ikut berlaku untuk pengajuan yang belum diteruskan ke Rektor
    const numbering = pick(cols, ['nomor_mode', 'nomor_format', 'nomor_awal']);
    if (Object.keys(numbering).length) {
      await repo.db.query(`UPDATE certificate_submissions SET ? WHERE template_id = ? AND status IN (${STATUS_BELUM_DITERUSKAN.map(() => '?').join(', ')})`, [numbering, id, ...STATUS_BELUM_DITERUSKAN]);
    }
    await this.attachTemplate(await repo.template(id));
    return serializeTemplate(await repo.template(id));
  }

  /**
   * Template yang dikaitkan ke kegiatan dipakai otomatis oleh pengajuan kegiatan itu
   * (bila pengajuan belum diteruskan dan belum memakai template milik kegiatan tersebut).
   */
  async attachTemplate(t) {
    if (!t || !t.workshop_id) return;
    const sub = await repo.submissionByWorkshop(t.workshop_id);
    if (!sub || !STATUS_BELUM_DITERUSKAN.includes(sub.status)) return;
    const current = sub.template_id ? await repo.template(sub.template_id) : null;
    if (current && current.workshop_id === t.workshop_id && !(t.partner_id && !current.partner_id)) return;
    await repo.updateRow('certificate_submissions', sub.id, { template_id: t.id, nomor_mode: t.nomor_mode, nomor_format: t.nomor_format, nomor_awal: t.nomor_awal });
    // Draf / ditolak: template belum dikunci, Humas masih bisa mengedit sebelum mengajukan
    if (!t.is_library && !['draf', 'ditolak-sekretariat'].includes(sub.status)) await repo.updateRow('certificate_templates', t.id, { status: 'dipakai' });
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

  async templateFile(id, user) {
    const t = await this.getTemplate(id, user);
    return { nama: t.berkas_nama, dataUrl: storage.publicUrl(t.berkas_data), url: storage.publicUrl(t.berkas_data) };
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
    data.penerima = attendees.map((a) => ({ userId: a.user_id, nama: a.nama, email: a.email, nomor: a.nomor || null }));
    data.mitraSignature = storage.publicUrl(s.mitra_signature);
    data.rektorSignature = storage.publicUrl(s.rektor_signature);
    data.mitraStamp = storage.publicUrl(s.mitra_stamp);
    data.mitra2Signature = storage.publicUrl(s.mitra2_signature);
    data.mitra2Stamp = storage.publicUrl(s.mitra2_stamp);
    data.rektorStamp = storage.publicUrl(s.rektor_stamp);
    return data;
  }

  /**
   * Template untuk kegiatan: template mitra yang dikaitkan ke kegiatan → template Humas yang
   * dikaitkan → desain bawaan Humas (pustaka).
   */
  async templateForWorkshop(w) {
    const [linked] = await repo.db.query(
      'SELECT * FROM certificate_templates WHERE workshop_id = ? ORDER BY (partner_id IS NOT NULL) DESC, id DESC LIMIT 1', [w.id]
    );
    if (linked[0]) return linked[0];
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
    if (!w || ['draft', 'diajukan', 'ditolak', 'dibatalkan'].includes(w.status)) return null;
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
      await repo.notify({ role_code: 'humas', judul: 'Ajukan Template Sertifikat', deskripsi: `${w.nama} telah selesai — pilih template lalu ajukan ke Sekretariat Rektor`, link: '/humas/template-sertifikat' });
    }
    await audit({ action: 'certificate.request', entity: 'certificate_submission', entityId: id, description: `Permintaan tanda tangan "${w.nama}" dibuat ${otomatis ? 'otomatis' : 'manual'} (${status})`, meta: { templateId: tpl?.id || null } });
    return id;
  }

  /** Buat permintaan untuk semua kegiatan yang sudah selesai tetapi belum punya pengajuan (dipanggil scheduler) */
  async ensureSubmissionsForFinished() {
    const [rows] = await repo.db.query(
      `SELECT w.id FROM workshops w LEFT JOIN certificate_submissions s ON s.workshop_id = w.id
       WHERE s.id IS NULL AND w.status NOT IN ('draft', 'diajukan', 'ditolak', 'dibatalkan')
         AND (w.status = 'selesai' OR w.tanggal_selesai < CURDATE())`
    );
    for (const r of rows) await this.ensureSubmission(r.id);
    return rows.length;
  }

  /** Humas: kirim permintaan tanda tangan sekarang (bila belum dibuat otomatis) */
  async createSubmission(body, user) {
    const w = await workshopsService.getRow(body.workshopId, user);
    if (!['berlangsung', 'selesai'].includes(w.status)) throw unprocessable('Permintaan tanda tangan dibuat setelah kegiatan berlangsung/selesai');
    const id = await this.ensureSubmission(w.id, { userId: user.id, otomatis: false });
    if (body.templateId) {
      const sub = await repo.submission(id);
      if (STATUS_BELUM_DITERUSKAN.includes(sub.status)) {
        const t = await repo.template(body.templateId);
        if (!t) throw notFound('Template tidak ditemukan');
        if (t.partner_id && !isPartnerOf(w, t.partner_id)) throw badRequest('Template mitra lain tidak dapat dipakai');
        await repo.updateRow('certificate_submissions', id, { template_id: t.id, nomor_mode: t.nomor_mode, nomor_format: t.nomor_format, nomor_awal: t.nomor_awal });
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
   * Humas mengajukan template sertifikat kegiatan UNAND (tanpa mitra) ke Sekretariat Rektor.
   * Template harus sudah dikaitkan ke kegiatan. Pengajuan yang ditolak dapat diajukan ulang.
   */
  async ajukanTemplate(templateId, user) {
    const t = await this.getTemplate(templateId, user);
    if (t.partner_id || t.is_library) throw unprocessable('Hanya template milik UNAND yang dapat diajukan');
    if (!t.workshop_id) throw unprocessable('Pilih kegiatan terkait pada template sebelum mengajukan');
    const [[w]] = await repo.db.query('SELECT id, nama, partner_id, status FROM workshops WHERE id = ?', [t.workshop_id]);
    if (!w) throw notFound('Kegiatan terkait tidak ditemukan');
    if (w.partner_id) throw unprocessable('Kegiatan bersama mitra ditandatangani Mitra terlebih dahulu dan tidak diajukan dari sini');
    if (['draft', 'diajukan', 'ditolak', 'dibatalkan'].includes(w.status)) throw unprocessable('Kegiatan masih draf atau sudah dibatalkan');
    const id = await this.ensureSubmission(w.id, { userId: user.id, otomatis: false });
    const sub = await repo.submission(id);
    if (!['draf', 'ditolak-sekretariat'].includes(sub.status)) throw unprocessable('Template kegiatan ini sudah diajukan ke Sekretariat Rektor');
    await this.ajukanSubmission(sub, user, t);
    return this.getSubmission(id, user);
  }

  /**
   * Humas mengirim template sertifikat kegiatan BERMITRA ke mitra penyelenggara terkait.
   * Tanda tangan pada sertifikat milik pimpinan mitra, jadi template dikaitkan ke pengajuan
   * kegiatan itu dan permintaan tanda tangan masuk ke akun mitra yang terhubung ke instansinya.
   */
  async kirimTemplateKeMitra(templateId, user) {
    const t = await this.getTemplate(templateId, user);
    if (t.partner_id || t.is_library) throw unprocessable('Hanya template milik UNAND yang dapat dikirim ke mitra');
    if (!t.workshop_id) throw unprocessable('Pilih kegiatan terkait pada template sebelum mengirim ke mitra');
    const [[w]] = await repo.db.query('SELECT id, nama, partner_id, partner2_id, status FROM workshops WHERE id = ?', [t.workshop_id]);
    if (!w) throw notFound('Kegiatan terkait tidak ditemukan');
    if (!w.partner_id) throw unprocessable('Kegiatan UNAND diajukan ke Sekretariat Rektor, bukan dikirim ke mitra');
    if (['draft', 'diajukan', 'ditolak', 'dibatalkan'].includes(w.status)) throw unprocessable('Kegiatan belum dipublikasikan atau sudah dibatalkan');
    const [[akun]] = await repo.db.query(
      `SELECT COUNT(*) AS n FROM users u JOIN roles r ON r.id = u.role_id
        WHERE r.code = 'mitra' AND u.status = 'Aktif' AND u.partner_id IN (?)`, [partnersOf(w)]
    );
    if (!Number(akun.n)) throw unprocessable('Mitra terkait belum memiliki akun aktif. Tambahkan akun mitra di Kelola Pengguna terlebih dahulu.');
    let sub = await repo.submissionByWorkshop(w.id);
    const baru = !sub;
    if (baru) sub = await repo.submission(await this.ensureSubmission(w.id, { userId: user.id, otomatis: false }));
    if (!sub) throw unprocessable('Permintaan tanda tangan belum dapat dibuat untuk kegiatan ini');
    if (sub.status !== 'menunggu-mitra' || sub.mitra_signed_at || sub.mitra2_signed_at) {
      throw unprocessable('Sertifikat kegiatan ini sudah ditandatangani mitra; template tidak dapat dikirim ulang');
    }
    if (sub.template_id && sub.template_id !== t.id) {
      await repo.db.query(
        `UPDATE certificate_templates SET status = 'dapat-dipakai', dikirim_mitra_at = NULL
         WHERE id = ? AND status = 'dipakai' AND NOT EXISTS (SELECT 1 FROM certificate_submissions WHERE template_id = ? AND id <> ?)`,
        [sub.template_id, sub.template_id, sub.id]
      );
    }
    await repo.updateRow('certificate_submissions', sub.id, { template_id: t.id, nomor_mode: t.nomor_mode, nomor_format: t.nomor_format, nomor_awal: t.nomor_awal });
    await repo.updateRow('certificate_templates', t.id, { status: 'dipakai', dikirim_mitra_at: new Date() });
    // Pengajuan baru sudah memberi tahu mitra (ensureSubmission); yang sudah ada diberi tahu template barunya
    if (!baru) {
      for (const pid of partnersOf(w)) {
        await repo.notify({ role_code: 'mitra', partner_id: pid, judul: 'Template Sertifikat dari Humas',
          deskripsi: `${w.nama} — periksa template lalu bubuhkan tanda tangan pimpinan Anda`, link: `/mitra/tanda-tangan/${sub.id}` });
      }
    }
    await audit({ action: 'certificate.template_send_partner', entity: 'certificate_template', entityId: t.id,
      description: `Humas mengirim template "${t.nama}" ke mitra penyelenggara "${w.nama}" untuk ditandatangani`, meta: { submissionId: sub.id } });
    return this.getSubmission(sub.id, user);
  }

  /** Pindahkan pengajuan UNAND (draf / ditolak) ke Sekretariat Rektor, opsional dengan template baru */
  async ajukanSubmission(sub, user, t = null) {
    const data = { status: 'menunggu-sekretariat', diajukan_oleh: user.id, diajukan_at: new Date(), tanggal_pengajuan: new Date() };
    if (t) {
      Object.assign(data, { template_id: t.id, nomor_mode: t.nomor_mode, nomor_format: t.nomor_format, nomor_awal: t.nomor_awal });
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
      deskripsi: `${s.workshop_nama} · Catatan: ${catatan}`.slice(0, 500), link: '/humas/template-sertifikat',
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
    if (body.templateId !== undefined) {
      const t = await repo.template(body.templateId);
      if (!t) throw notFound('Template tidak ditemukan');
      if (t.partner_id && !isPartnerOf(s, t.partner_id)) throw badRequest('Template mitra lain tidak dapat dipakai');
      data.template_id = t.id;
      if (s.template_id && s.template_id !== t.id) {
        // Template lama kembali tersedia bila tidak dipakai pengajuan lain
        await repo.db.query(
          `UPDATE certificate_templates SET status = 'dapat-dipakai'
           WHERE id = ? AND status = 'dipakai' AND NOT EXISTS (SELECT 1 FROM certificate_submissions WHERE template_id = ? AND id <> ?)`,
          [s.template_id, s.template_id, s.id]
        );
      }
      if (!t.is_library) await repo.updateRow('certificate_templates', t.id, { status: 'dipakai' });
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
    const signature = rawSignature && rawSignature.startsWith('data:') ? storage.saveDataUrl(rawSignature, 'signatures') : null;
    const rawStamp = body.stamp ? String(body.stamp).slice(0, 3_000_000) : null;
    const stamp = rawStamp && /^data:image\/(png|jpeg|webp);base64,/.test(rawStamp) ? storage.saveDataUrl(rawStamp, 'stamps') : null;
    let data;
    if (user.role === 'mitra') {
      if (s.status !== 'menunggu-mitra') throw unprocessable('Pengajuan ini tidak sedang menunggu tanda tangan mitra');
      data = this.dataTtdMitra(s, user, signature, stamp);
      await this.notifyTtdMitra(s, user, data.status);
    } else {
      if (s.status !== 'menunggu-rektor') throw unprocessable('Pengajuan ini tidak sedang menunggu tanda tangan Rektor');
      data = { status: 'siap-dikirim', rektor_signed_at: new Date(), rektor_signed_by: user.id, rektor_signature: signature, rektor_stamp: stamp };
      await repo.notify({ role_code: 'sekretariat', judul: 'Sertifikat Ditandatangani Rektor', deskripsi: `${s.workshop_nama} — siap dikirim ke peserta`, link: `/sekretariat/sertifikat/${s.id}` });
    }
    await repo.updateRow('certificate_submissions', s.id, data);
    await audit({ action: 'certificate.sign', entity: 'certificate_submission', entityId: s.id, docHash,
      description: `TTE ${user.role === 'mitra' ? 'Mitra' : 'Rektor'} untuk "${s.workshop_nama}"${s.nomor_sk ? ` (SK ${s.nomor_sk})` : ''}`,
      meta: { statusSebelum: s.status, statusSesudah: data.status, workshopId: s.workshop_id } });
    return this.getSubmission(s.id, user);
  }

  /**
   * Kolom tanda tangan pimpinan mitra (mitra 1 → mitra_*, mitra 2 → mitra2_*).
   * Pengajuan lanjut bila seluruh mitra sudah menandatangani:
   *  - alur lama (perlu Rektor) → Sekretariat
   *  - kegiatan bermitra (terbit oleh mitra) → siap diterbitkan mitra
   */
  dataTtdMitra(s, user, signature, stamp) {
    const slot = partnerSlot(s, user.partnerId);
    if (!slot) throw forbidden();
    const p = slot === 1 ? 'mitra' : 'mitra2';
    if (s[`${p}_signed_at`]) throw unprocessable('Pimpinan instansi Anda sudah menandatangani sertifikat ini');
    const lengkap = (slot === 1 || s.mitra_signed_at) && (!s.partner2_id || slot === 2 || s.mitra2_signed_at);
    const status = !lengkap ? 'menunggu-mitra' : s.perlu_rektor ? 'menunggu-sekretariat' : 'siap-dikirim';
    return { status, [`${p}_signed_at`]: new Date(), [`${p}_signed_by`]: user.id, [`${p}_signature`]: signature, [`${p}_stamp`]: stamp };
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
    const signature = rawSignature && rawSignature.startsWith('data:') ? storage.saveDataUrl(rawSignature, 'signatures') : null;
    const rawStamp = body.stamp ? String(body.stamp).slice(0, 3_000_000) : null;
    const stamp = rawStamp && /^data:image\/(png|jpeg|webp);base64,/.test(rawStamp) ? storage.saveDataUrl(rawStamp, 'stamps') : null;
    const menunggu = user.role === 'mitra' ? 'menunggu-mitra' : 'menunggu-rektor';
    const results = [];
    for (const id of ids) {
      try {
        const s = await this.getSubmissionRow(id, user);
        if (s.status !== menunggu) throw unprocessable(user.role === 'mitra' ? 'Tidak sedang menunggu tanda tangan mitra' : 'Tidak sedang menunggu tanda tangan Rektor');
        const docHash = hashDocument({ submission: s.id, workshop: s.workshop_id, nama: s.workshop_nama, nomorSk: s.nomor_sk, template: s.template_id, peran: user.role, signature: rawSignature || '' });
        const data = user.role === 'mitra'
          ? this.dataTtdMitra(s, user, signature, stamp)
          : { status: 'siap-dikirim', rektor_signed_at: new Date(), rektor_signed_by: user.id, rektor_signature: signature, rektor_stamp: stamp };
        if (user.role === 'mitra') await this.notifyTtdMitra(s, user, data.status);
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
        link: '/sekretariat/sertifikat',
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
      await repo.notify({ user_id: a.user_id, judul: 'Sertifikat sudah bisa diunduh', deskripsi: `Sertifikat ${s.workshop_nama} telah terbit — unduh dari halaman Sertifikat`, link: '/peserta/sertifikat' });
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
        sub?.mitra_signed_at ? { peran: `Pimpinan ${c.partner_nama || 'Mitra'}`, nama: sub.mitra_signer, waktu: sub.mitra_signed_at } : null,
        sub?.mitra2_signed_at ? { peran: `Pimpinan ${c.partner2_nama || 'Mitra'}`, nama: sub.mitra2_signer, waktu: sub.mitra2_signed_at } : null,
        sub?.rektor_signed_at ? { peran: 'Rektor Universitas Andalas', nama: sub.rektor_signer, waktu: sub.rektor_signed_at } : null,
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
  async certificatePdf(code, user) {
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
    const safe = String(c.nomor).replace(/[^\w.-]+/g, '-');
    return { buffer, filename: `Sertifikat-${safe}.pdf` };
  }
}

module.exports = new CertificatesService();
