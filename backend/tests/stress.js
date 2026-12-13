process.env.RATE_LIMIT_API = '1000000';
process.env.RATE_LIMIT_LOGIN = '1000000';

const { setup, teardown, api, loginAs, query, nimUji, PASSWORD } = require('./helpers');

const N = Math.max(60, parseInt(process.argv[2], 10) || 300);
const KUOTA = 50;
const LOKASI = { lat: -0.9145123, lng: 100.4602456 };

const hijau = (s) => `\x1b[32m${s}\x1b[0m`;
const merah = (s) => `\x1b[31m${s}\x1b[0m`;
const tebal = (s) => `\x1b[1m${s}\x1b[0m`;

async function serentak(daftar) {
  const mulai = performance.now();
  let ulang = 0;
  const jalankan = async (f, coba = 0) => {
    try {
      return await f();
    } catch (e) {
      const kode = e.cause?.code || e.cause?.message || '-';
      if (kode === 'ECONNREFUSED' && coba < 8) {
        ulang += 1;
        await new Promise((r) => setTimeout(r, 50 + Math.random() * 250));
        return jalankan(f, coba + 1);
      }
      return { status: 0, body: { message: `${e.message} (${kode})` } };
    }
  };
  const hasil = await Promise.all(daftar.map((f) => jalankan(f)));
  const ms = performance.now() - mulai;
  const status = {};
  hasil.forEach((r) => { status[r.status] = (status[r.status] || 0) + 1; });
  return { hasil, ms, status, ulang };
}

const ringkas = (label, r) =>
  console.log(`  ${label.padEnd(22)} ${String(r.hasil.length).padStart(4)} permintaan  ${(r.ms / 1000).toFixed(2).padStart(6)} s  status ${JSON.stringify(r.status)}${r.ulang ? `  (sambung ulang ${r.ulang}×)` : ''}`);

async function salin(tabel, contoh, ubah) {
  const baris = { ...contoh, ...ubah };
  delete baris.id;
  Object.keys(baris).forEach((k) => {
    const v = baris[k];
    if (v && typeof v === 'object' && !(v instanceof Date) && !Buffer.isBuffer(v)) baris[k] = JSON.stringify(v);
  });
  const res = await query(`INSERT INTO ${tabel} SET ?`, [baris]);
  return res.insertId;
}

async function main() {
  console.log(tebal(`\nStress test SERTA UNAND — ${N} peserta serentak\n`));
  await setup();

  const [demo] = await query("SELECT * FROM users WHERE email = 'peserta@unand.ac.id'");
  const stamp = Date.now();
  const peserta = [];
  for (let i = 0; i < N; i += 1) {
    const nim = nimUji();
    const id = await salin('users', demo, { nama: `Peserta Stress ${i + 1}`, email: `stress${i}.${stamp}@mail.test`, nim });
    peserta.push({ id, nim });
  }

  const [contohW] = await query("SELECT * FROM workshops WHERE mode = 'offline' AND location_id IS NOT NULL LIMIT 1");
  const besok = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
  const hariIni = new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10);
  const kuotaId = await salin('workshops', contohW, {
    nama: `Stress Kuota ${stamp}`, slug: `stress-kuota-${stamp}`, kuota: KUOTA, status: 'publik',
    status_pendaftaran: 'dibuka', status_presensi: 'belum-dibuka', tanggal_mulai: besok, tanggal_selesai: besok,
    tanggal_list: null, form_pendaftaran: null, diarsipkan_at: null,
  });
  const presensiId = await salin('workshops', contohW, {
    nama: `Stress Presensi ${stamp}`, slug: `stress-presensi-${stamp}`, kuota: null, status: 'berlangsung',
    status_pendaftaran: 'ditutup', status_presensi: 'dibuka', tanggal_mulai: hariIni, tanggal_selesai: hariIni,
    tanggal_list: null, waktu_mulai: '00:00:00', waktu_selesai: '23:59:59', form_pendaftaran: null, diarsipkan_at: null,
  });
  await query('UPDATE locations SET latitude = ?, longitude = ?, radius = 100 WHERE id = ?', [LOKASI.lat, LOKASI.lng, contohW.location_id]);
  await query('INSERT INTO registrations (workshop_id, user_id, status) VALUES ?', [peserta.map((p) => [presensiId, p.id, 'terdaftar'])]);

  console.log(tebal('1) Login'));
  const login = await serentak(peserta.map((p) => () => api('POST', '/auth/login', { body: { email: p.nim, password: PASSWORD } })));
  ringkas('login serentak', login);
  login.hasil.forEach((r, i) => {
    const m = /wu_session=([^;]+)/.exec(r.headers?.get('set-cookie') || '');
    peserta[i].sesi = m && m[1];
  });
  const gagal = login.hasil.find((r) => r.status !== 200);
  if (gagal) console.log('  contoh gagal:', gagal.status, gagal.body?.message);
  const siap = peserta.filter((p) => p.sesi);

  console.log(tebal(`2) Pendaftaran serentak ke kegiatan berkuota ${KUOTA}`));
  const daftar = await serentak(siap.map((p) => () => api('POST', '/registrations', { session: p.sesi, body: { workshopId: kuotaId } })));
  ringkas('daftar serentak', daftar);

  console.log(tebal('3) Presensi serentak (2× per peserta, simulasi klik ganda)'));
  const humas = await loginAs('humas');
  const qr = await api('POST', '/attendance/generate-qr', { session: humas, body: { workshopId: presensiId, minutes: 15 } });
  if (qr.status !== 201) throw new Error(`Gagal membuat kode QR: ${qr.body.message}`);
  const kode = qr.body.data.token;
  const kirim = (p, j) => () => api('POST', '/attendance/check-in', {
    session: p.sesi,
    body: {
      workshopId: presensiId, code: kode, accuracy: 10, sumber: 'android', dikirimAt: Date.now(), posisiAt: Date.now(),
      latitude: LOKASI.lat + ((p.id % 50) + j) * 0.0000013, longitude: LOKASI.lng + (p.id % 37) * 0.0000011,
    },
  });
  const presensi = await serentak(siap.flatMap((p) => [kirim(p, 0), kirim(p, 1)]));
  ringkas('check-in serentak', presensi);

  const [a] = await query("SELECT COUNT(*) AS n FROM registrations WHERE workshop_id = ? AND status = 'terdaftar'", [kuotaId]);
  const [b] = await query(`SELECT COUNT(*) AS n, COUNT(DISTINCT a.registration_id) AS unik FROM attendances a
                              JOIN registrations r ON r.id = a.registration_id WHERE r.workshop_id = ? AND a.status = 'hadir'`, [presensiId]);
  const db = { terdaftarKuota50: Number(a.n), hadirPresensi: Number(b.n), hadirUnik: Number(b.unik) };

  const cek = [
    [`login berhasil = ${N}`, siap.length === N],
    [`pendaftar tidak melebihi kuota (tepat ${KUOTA})`, db.terdaftarKuota50 === KUOTA],
    [`presensi hadir tercatat = ${N}`, db.hadirPresensi === N],
    ['tanpa presensi ganda (hadirUnik = hadirPresensi)', db.hadirUnik === db.hadirPresensi],
    ['tidak ada error server (5xx)', ![login, daftar, presensi].some((r) => Object.keys(r.status).some((s) => s >= 500 || s === '0'))],
  ];
  console.log(tebal('\nPemeriksaan'));
  cek.forEach(([nama, ok]) => console.log(`  ${ok ? hijau('✔') : merah('✘')} ${nama}`));
  console.log('\n' + hijau(`DB ${JSON.stringify(db)}`) + '\n');

  await teardown();
  process.exit(cek.every(([, ok]) => ok) ? 0 : 1);
}

main().catch(async (err) => {
  console.error(merah(`Stress test gagal: ${err.stack || err.message}`));
  try { await teardown(); } catch { }
  process.exit(1);
});
