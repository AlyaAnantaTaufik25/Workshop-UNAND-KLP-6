/** Kuota: bila penuh pendaftaran ditolak (fitur waiting list sudah dihapus) */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { setup, teardown, api, loginAs, query, createPeserta } = require('./helpers');

let humas;
let slug;
const peserta = {};

const bearer = (name) => ({ Authorization: `Bearer ${peserta[name]}` });
const call = (method, url, name, body) => api(method, url, { origin: null, headers: bearer(name), body });
const mine = async (name) => (await call('GET', `/workshops/${slug}`, name)).body.data.myRegistration;

before(async () => {
  await setup();
  humas = await loginAs('humas');
  const created = await api('POST', '/workshops', {
    session: humas,
    body: {
      nama: 'Uji Kuota', jenis: 'Workshop', mode: 'online', tanggalMulai: '2030-01-10', tanggalSelesai: '2030-01-10',
      kuotaJenis: 'Terbatas', kuota: 1, status: 'publik', statusPendaftaran: 'dibuka',
    },
  });
  assert.equal(created.status, 201, created.body.message);
  slug = created.body.data.slug;
  for (const name of ['ani', 'budi', 'citra']) {
    peserta[name] = (await createPeserta(name, `${name}@example.com`)).token;
  }
});
after(teardown);

test('kuota 1: pendaftar pertama terdaftar, berikutnya ditolak karena kuota penuh (tanpa waiting list)', async () => {
  assert.equal((await call('POST', '/registrations', 'ani', { workshopId: slug })).status, 201);
  const penuh = await call('POST', '/registrations', 'budi', { workshopId: slug });
  assert.equal(penuh.status, 422);
  assert.match(penuh.body.message, /penuh/i);
  assert.equal((await mine('ani')).status, 'registered');
  assert.ok(!(await mine('budi')), 'budi tidak tercatat sebagai pendaftar');
  const w = (await call('GET', `/workshops/${slug}`, 'budi')).body.data;
  assert.equal(w.quota, 'Kuota penuh');
  assert.ok(!('waitingListEnabled' in w));
});

test('pembatalan membuka kursi: peserta lain dapat mendaftar', async () => {
  const ani = await mine('ani');
  const res = await call('PATCH', `/registrations/${ani.registrationId}/cancel`, 'ani');
  assert.equal(res.status, 200, res.body.message);
  assert.equal((await call('POST', '/registrations', 'budi', { workshopId: slug })).status, 201);
  assert.equal((await mine('budi')).status, 'registered');
});

test('pembatalan ganda ditolak (bukan 500)', async () => {
  const ani = await mine('ani');
  const res = await call('PATCH', `/registrations/${ani.registrationId}/cancel`, 'ani');
  assert.equal(res.status, 422);
});

test('kuota dinaikkan humas → peserta berikutnya dapat mendaftar', async () => {
  const res = await api('PUT', `/workshops/${slug}`, { session: humas, body: { kuotaJenis: 'Terbatas', kuota: 3 } });
  assert.equal(res.status, 200, res.body.message);
  assert.equal((await call('POST', '/registrations', 'citra', { workshopId: slug })).status, 201);
  const [{ n }] = await query("SELECT COUNT(*) n FROM registrations r JOIN workshops w ON w.id = r.workshop_id WHERE w.slug = ? AND r.status = 'waiting'", [slug]);
  assert.equal(Number(n), 0);
});

test('pendaftaran ganda bersamaan dari peserta yang sama → satu berhasil, lainnya 409', async () => {
  peserta.dodi = (await createPeserta('dodi', 'dodi@example.com')).token;
  const results = await Promise.all([1, 2, 3].map(() => call('POST', '/registrations', 'dodi', { workshopId: slug })));
  const codes = results.map((r) => r.status).sort();
  assert.equal(codes.filter((c) => c === 201).length, 1, JSON.stringify(codes));
  assert.ok(codes.every((c) => c === 201 || c === 409), JSON.stringify(codes));
});

test('id notifikasi tidak valid ditolak 400, bukan galat server', async () => {
  for (const id of [[1, 2], { id: 1 }, 'abc', -3]) {
    const res = await call('PATCH', '/notifications/read', 'budi', { id });
    assert.equal(res.status, 400, JSON.stringify(id));
  }
});
