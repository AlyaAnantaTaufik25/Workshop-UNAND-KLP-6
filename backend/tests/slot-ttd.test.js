/** Posisi tanda tangan tetap: slot penandatangan yang belum TTD sudah dipesan sejak awal */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { slotTandaTangan } = require('../src/services/certificatePdf.service');

const c = { partner_nama: 'PT Semen Padang' };

test('mitra + UNAND: slot Rektor dipesan sebelum Rektor TTD sehingga posisi mitra tidak bergeser', () => {
  const sebelum = slotTandaTangan(c, { perlu_mitra: 1, perlu_rektor: 1, mitra_signed_at: '2026-12-01 10:00:00', mitra_signer: 'Direktur' });
  const sesudah = slotTandaTangan(c, { perlu_mitra: 1, perlu_rektor: 1, mitra_signed_at: '2026-12-01 10:00:00', mitra_signer: 'Direktur', rektor_signed_at: '2026-12-02 10:00:00', rektor_signer: 'Rektor' });
  assert.deepEqual(sebelum.map((s) => s.jabatan), sesudah.map((s) => s.jabatan));
  assert.equal(sebelum.length, 2);
  assert.equal(sebelum[1].signed, false);
  assert.equal(sebelum[1].nama, '');
  assert.equal(sesudah[1].signed, true);
});

test('dua mitra: slot mitra kedua dipesan sejak mitra pertama TTD', () => {
  const s = slotTandaTangan({ ...c, partner2_nama: 'Bank Nagari' }, { perlu_mitra: 1, perlu_rektor: 0, partner2_id: 2, mitra_signed_at: '2026-12-01 10:00:00' });
  assert.deepEqual(s.map((x) => x.signed), [true, false]);
});

test('UNAND saja: satu slot Rektor', () => {
  assert.deepEqual(slotTandaTangan(c, { perlu_mitra: 0, perlu_rektor: 1 }).map((x) => x.jabatan), ['Rektor Universitas Andalas']);
});
