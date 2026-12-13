const locationsRepository = require('./locations.repository');
const { notFound, badRequest, conflict } = require('../../utils/http.util');
const ruang = require('../../services/jadwalRuangan.service');

const tgl = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : null);

function serialize(l) {
  return {
    id: l.id,
    gedung: l.gedung,
    ruangan: l.ruangan,
    lokasi: l.lokasi || '',
    lat: l.latitude !== null ? String(Number(l.latitude)) : '',
    lng: l.longitude !== null ? String(Number(l.longitude)) : '',
    radius: Number(l.radius),
    jumlahKegiatan: Number(l.jumlah_kegiatan || 0),
  };
}

function toColumns(body) {
  const data = {};
  if (body.gedung !== undefined) data.gedung = String(body.gedung).trim();
  if (body.ruangan !== undefined) data.ruangan = String(body.ruangan).trim();
  if (body.lokasi !== undefined) data.lokasi = body.lokasi || null;
  // Koordinat boleh memakai koma desimal ("-0,914488") — format angka Indonesia
  const num = (v, label) => {
    if (v === '' || v === null || v === undefined) return null;
    const n = Number(String(v).trim().replace(',', '.'));
    if (!Number.isFinite(n)) throw badRequest(`${label} harus berupa angka, mis. -0.914488`);
    return n;
  };
  if (body.lat !== undefined) data.latitude = num(body.lat, 'Latitude');
  if (body.lng !== undefined) data.longitude = num(body.lng, 'Longitude');
  if (body.radius !== undefined) data.radius = parseInt(body.radius, 10) || 100;
  if (data.latitude !== undefined && data.latitude !== null && (data.latitude < -90 || data.latitude > 90)) throw badRequest('Latitude harus antara -90 dan 90');
  if (data.longitude !== undefined && data.longitude !== null && (data.longitude < -180 || data.longitude > 180)) throw badRequest('Longitude harus antara -180 dan 180');
  return data;
}

/**
 * Business Logic Layer untuk modul locations (gedung & ruangan)
 */
class LocationsService {
  constructor() {
    this.repository = locationsRepository;
  }

  async list() {
    return (await this.repository.findAll()).map(serialize);
  }

  async get(id) {
    const l = await this.repository.findById(id);
    if (!l) throw notFound('Lokasi tidak ditemukan');
    return serialize(l);
  }

  /**
   * Kalender ketersediaan: pemakaian ruangan per sesi pada rentang tanggal (maks. 62 hari).
   * ?dari=YYYY-MM-DD&sampai=YYYY-MM-DD&locationId=…
   */
  async jadwal(query = {}, user = null) {
    const dari = tgl(query.dari);
    const sampai = tgl(query.sampai);
    if (!dari || !sampai) throw badRequest('Parameter dari & sampai (YYYY-MM-DD) wajib diisi');
    if (sampai < dari) throw badRequest('Tanggal sampai tidak boleh sebelum tanggal dari');
    if ((Date.parse(sampai) - Date.parse(dari)) / 86400000 > 62) throw badRequest('Rentang kalender maksimal 62 hari');
    const locationId = query.locationId ? Number(query.locationId) : null;
    const [ruangan, pemakaian] = await Promise.all([this.list(), ruang.pemakaianRuangan({ locationId, dari, sampai })]);
    // Mitra: data kegiatan hanya untuk instansi penyelenggaranya — kegiatan instansi lain disamarkan
    // (hanya terlihat ruangannya terpakai, tanpa nama/status)
    const { STATUS_BELUM_PUBLIK } = require('../../utils/partner.util');
    const tampil = pemakaian.map(({ partnerIds, ...p }) => {
      const milik = user?.role !== 'mitra' || partnerIds.includes(user.partnerId);
      if (milik) return { ...p, milik };
      return {
        ...p,
        milik,
        workshopId: null,
        slug: null,
        nama: STATUS_BELUM_PUBLIK.includes(p.status) ? 'Kegiatan lain (belum dipublikasikan)' : 'Ruangan terpakai (kegiatan lain)',
        jenis: null,
        penyelenggara: null,
        judul: null,
        status: p.status, // status asli (sama dengan data Humas), hanya identitas kegiatan yang disamarkan
        poster: null,
        pemateri: null,
        tema: null,
        kuota: null,
        terdaftar: 0,
        tanggalMulai: undefined,
        tanggalSelesai: undefined,
      };
    });
    return { dari, sampai, ruangan: locationId ? ruangan.filter((r) => r.id === locationId) : ruangan, pemakaian: tampil };
  }

  /**
   * Cek bentrok sebelum menyimpan kegiatan (dipakai form kegiatan):
   * body { locationId, tanggalMulai, tanggalSelesai?, tanggalList?, waktuMulai?, waktuSelesai?, jadwalSesi?, kecualiId? }
   */
  async cekBentrok(body = {}) {
    const mulai = tgl(body.tanggalMulai) || (Array.isArray(body.tanggalList) && body.tanggalList.length ? String(body.tanggalList[0]).slice(0, 10) : null);
    let locationId = Number(body.locationId) || null;
    if (!locationId && body.gedung && body.ruangan) {
      const [[loc]] = await this.repository.db.query('SELECT id FROM locations WHERE gedung = ? AND ruangan = ?', [body.gedung, body.ruangan]);
      locationId = loc ? loc.id : null;
    }
    if (body.mode === 'online' || !locationId || !mulai) return { bentrok: false, pesan: null, daftar: [] };
    const list = Array.isArray(body.tanggalList) && body.tanggalList.length >= 2 ? body.tanggalList.map((d) => String(d).slice(0, 10)) : null;
    const row = {
      mode: 'offline', status: 'publik', location_id: locationId,
      tanggal_mulai: list ? [...list].sort()[0] : mulai,
      tanggal_selesai: list ? [...list].sort().slice(-1)[0] : (tgl(body.tanggalSelesai) || mulai),
      tanggal_list: list ? JSON.stringify(list) : null,
      waktu_mulai: body.waktuMulai || null, waktu_selesai: body.waktuSelesai || null,
      jadwal_sesi: Array.isArray(body.jadwalSesi) ? JSON.stringify(body.jadwalSesi) : null,
    };
    const bentrok = await ruang.cariBentrok(row, body.kecualiId ? Number(body.kecualiId) : null);
    return { bentrok: bentrok.length > 0, pesan: bentrok.length ? ruang.pesanBentrok(bentrok) : null, daftar: ruang.ringkasBentrok(bentrok) };
  }

  async create(body) {
    const data = toColumns(body);
    if (!data.gedung && !data.ruangan) throw badRequest('Nama gedung dan nama ruangan wajib diisi');
    if (!data.gedung) throw badRequest('Nama gedung wajib diisi');
    if (!data.ruangan) throw badRequest('Nama ruangan wajib diisi');
    const id = await this.repository.create(data);
    return this.get(id);
  }

  async update(id, body) {
    await this.get(id);
    const data = toColumns(body);
    // Nama gedung/ruangan tidak boleh dikosongkan saat mengubah data
    if (data.gedung !== undefined && !data.gedung) throw badRequest('Nama gedung wajib diisi');
    if (data.ruangan !== undefined && !data.ruangan) throw badRequest('Nama ruangan wajib diisi');
    await this.repository.update(id, data);
    return this.get(id);
  }

  /** Ruangan yang masih dipakai kegiatan (status apa pun) tidak dapat dihapus */
  async remove(id) {
    const l = await this.get(id);
    if (l.jumlahKegiatan > 0) {
      throw conflict(`${l.gedung} · ${l.ruangan} masih dipakai oleh ${l.jumlahKegiatan} kegiatan, sehingga tidak dapat dihapus. Pindahkan kegiatan tersebut ke ruangan lain terlebih dahulu.`);
    }
    await this.repository.remove(id);
  }
}

module.exports = new LocationsService();
