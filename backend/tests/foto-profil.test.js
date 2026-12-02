/** Foto profil (semua aktor) & penguncian data peserta */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const { setup, teardown, api, loginAs, query } = require('./helpers');
const { resolvePath } = require('../src/services/storage.service');

// PNG 1×1 piksel yang valid
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

let sessions;

before(async () => {
  await setup();
  const roles = ['humas', 'sekretariat', 'rektor', 'mitra', 'peserta'];
  sessions = {};
  const list = await Promise.all(roles.map(loginAs));
  roles.forEach((r, i) => { sessions[r] = list[i]; });
});
after(teardown);

test('semua aktor dapat mengganti foto profil, tersimpan di database & disk', async () => {
  for (const [role, session] of Object.entries(sessions)) {
    const res = await api('PUT', '/auth/me/photo', { session, body: { foto: PNG } });
    assert.equal(res.status, 200, `${role}: ${res.body.message}`);
    const url = res.body.data.fotoProfil;
    assert.match(url, /\/uploads\/avatars\/\d{4}\/\d{2}\/[a-f0-9]+\.png$/, `${role}: URL foto`);

    const [row] = await query('SELECT foto_profil FROM users WHERE id = ?', [res.body.data.id]);
    assert.ok(row.foto_profil.startsWith('/uploads/avatars/'), `${role}: tersimpan di kolom foto_profil`);
    assert.ok(fs.existsSync(resolvePath(row.foto_profil)), `${role}: berkas ada di disk`);

    const me = await api('GET', '/auth/me', { session });
    assert.equal(me.body.data.fotoProfil, url, `${role}: /auth/me mengembalikan foto`);
  }
});

test('mengganti foto menghapus berkas lama; hapus foto kembali ke inisial', async () => {
  const session = sessions.peserta;
  const first = await api('PUT', '/auth/me/photo', { session, body: { foto: PNG } });
  const [{ foto_profil: lama }] = await query('SELECT foto_profil FROM users WHERE id = ?', [first.body.data.id]);
  await api('PUT', '/auth/me/photo', { session, body: { foto: PNG } });
  await new Promise((r) => setTimeout(r, 50));
  assert.ok(!fs.existsSync(resolvePath(lama)), 'berkas lama dihapus');

  const del = await api('DELETE', '/auth/me/photo', { session });
  assert.equal(del.status, 200);
  assert.equal(del.body.data.fotoProfil, null);
  const [row] = await query('SELECT foto_profil FROM users WHERE id = ?', [first.body.data.id]);
  assert.equal(row.foto_profil, null);
});

test('foto ditolak bila bukan gambar, format salah, atau terlalu besar', async () => {
  const session = sessions.humas;
  const bad = [
    { foto: 'bukan-data-url' },
    { foto: 'data:application/pdf;base64,JVBERi0xLjQK' },
    { foto: `data:image/png;base64,${Buffer.from('ini teks, bukan gambar PNG').toString('base64')}` },
    { foto: `data:image/jpeg;base64,${Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(2 * 1024 * 1024 + 10)]).toString('base64')}` },
    {},
  ];
  for (const body of bad) {
    const res = await api('PUT', '/auth/me/photo', { session, body });
    assert.equal(res.status, 400, res.body.message);
  }
  const anon = await api('PUT', '/auth/me/photo', { body: { foto: PNG } });
  assert.equal(anon.status, 401);
});

test('peserta tidak dapat mengubah datanya sendiri (kecuali kata sandi & foto)', async () => {
  const session = sessions.peserta;
  const before = await api('GET', '/auth/me', { session });
  const res = await api('PUT', '/auth/me', { session, body: { nama: 'Nama Diubah', telepon: '0800000000' } });
  assert.equal(res.status, 403);
  const viaUsers = await api('PUT', `/users/${before.body.data.id}`, { session, body: { nama: 'Nama Diubah' } });
  assert.equal(viaUsers.status, 403);
  const after = await api('GET', '/auth/me', { session });
  assert.equal(after.body.data.nama, before.body.data.nama, 'nama tidak berubah');

  // Aktor lain tetap dapat memperbarui profilnya
  const humas = await api('PUT', '/auth/me', { session: sessions.humas, body: { telepon: '081234567890' } });
  assert.equal(humas.status, 200);
});

test('Humas melihat foto pengguna di daftar Kelola Pengguna', async () => {
  await api('PUT', '/auth/me/photo', { session: sessions.mitra, body: { foto: PNG } });
  const res = await api('GET', '/users?role=mitra', { session: sessions.humas });
  assert.equal(res.status, 200);
  const items = Array.isArray(res.body.data) ? res.body.data : res.body.data.items;
  assert.ok(items.some((u) => u.fotoProfil && u.fotoProfil.includes('/uploads/avatars/')));
});
