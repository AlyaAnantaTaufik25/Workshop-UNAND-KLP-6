/**
 * Push notification ke aplikasi mobile lewat Firebase Cloud Messaging (FCM HTTP v1).
 * Tanpa dependensi tambahan: token akses OAuth2 dibuat dari service account (JWT RS256).
 *
 * Aktif bila salah satu env berikut diisi (lihat docs/PUSH-NOTIFICATION.md):
 *   FCM_SERVICE_ACCOUNT_FILE=./firebase-service-account.json
 *   FCM_SERVICE_ACCOUNT_JSON=<isi JSON service account, atau base64-nya>
 * Bila tidak diisi, push dilewati diam-diam (notifikasi lonceng/SSE/email tetap jalan).
 *
 * Dipanggil oleh notifier.service setiap kali notifikasi dibuat — tidak memblokir pemanggil.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { pool } = require('../config/database');
const logger = require('../utils/logger.util');

const SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
let akun; // service account (cache); null = tidak dikonfigurasi
let aksesToken = null; // { token, exp }
let transportUji = null; // tes: tangkap pesan tanpa memanggil FCM

function serviceAccount() {
  if (akun !== undefined) return akun;
  akun = null;
  try {
    let raw = process.env.FCM_SERVICE_ACCOUNT_JSON || '';
    if (!raw && process.env.FCM_SERVICE_ACCOUNT_FILE) {
      raw = fs.readFileSync(path.resolve(process.cwd(), process.env.FCM_SERVICE_ACCOUNT_FILE), 'utf8');
    }
    if (raw) {
      if (!raw.trim().startsWith('{')) raw = Buffer.from(raw, 'base64').toString('utf8');
      const j = JSON.parse(raw);
      if (j.client_email && j.private_key && j.project_id) akun = j;
      else logger.warn('[Push] Service account FCM tidak lengkap (client_email/private_key/project_id)');
    }
  } catch (err) {
    logger.warn(`[Push] Service account FCM tidak bisa dibaca: ${err.message}`);
  }
  return akun;
}

const aktif = () => Boolean(transportUji || serviceAccount());

const b64url = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');

async function tokenAkses() {
  const sa = serviceAccount();
  const now = Math.floor(Date.now() / 1000);
  if (aksesToken && aksesToken.exp - 60 > now) return aksesToken.token;
  const tokenUri = sa.token_uri || 'https://oauth2.googleapis.com/token';
  const head = b64url({ alg: 'RS256', typ: 'JWT' });
  const body = b64url({ iss: sa.client_email, scope: SCOPE, aud: tokenUri, iat: now, exp: now + 3600 });
  const sign = crypto.createSign('RSA-SHA256').update(`${head}.${body}`).sign(sa.private_key, 'base64url');
  const res = await fetch(tokenUri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${head}.${body}.${sign}` }),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.access_token) throw new Error(`token OAuth FCM gagal (${res.status}) ${j.error_description || j.error || ''}`.trim());
  aksesToken = { token: j.access_token, exp: now + Number(j.expires_in || 3600) };
  return aksesToken.token;
}

/** Kirim satu pesan; mengembalikan 'ok' | 'invalid' (token tak berlaku) | 'error' */
async function kirimSatu(token, pesan) {
  if (transportUji) return transportUji(token, pesan);
  const sa = serviceAccount();
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await tokenAkses()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: {
        token,
        notification: { title: pesan.judul, body: pesan.deskripsi || '' },
        data: { link: pesan.link || '', notificationId: String(pesan.id || '') },
        android: { priority: 'high', notification: { tag: `notif-${pesan.id || ''}` } },
        apns: { payload: { aps: { sound: 'default' } } },
      },
    }),
  });
  if (res.ok) return 'ok';
  const j = await res.json().catch(() => ({}));
  const kode = j?.error?.details?.find?.((d) => d.errorCode)?.errorCode || j?.error?.status;
  if (res.status === 404 || ['UNREGISTERED', 'INVALID_ARGUMENT', 'SENDER_ID_MISMATCH'].includes(kode)) return 'invalid';
  logger.warn(`[Push] FCM ${res.status} ${kode || ''} ${j?.error?.message || ''}`.trim());
  return 'error';
}

/** Token perangkat milik penerima notifikasi (user tertentu atau satu role / mitra) */
async function tokenPenerima({ userId, roleCode, partnerId }) {
  if (userId) {
    const [rows] = await pool.query(
      "SELECT d.token FROM device_tokens d JOIN users u ON u.id = d.user_id WHERE d.user_id = ? AND u.status = 'Aktif'", [userId]
    );
    return rows.map((r) => r.token);
  }
  if (!roleCode) return [];
  const params = [roleCode];
  let sql = `SELECT d.token FROM device_tokens d JOIN users u ON u.id = d.user_id JOIN roles r ON r.id = u.role_id
             WHERE r.code = ? AND u.status = 'Aktif'`;
  if (partnerId) { sql += ' AND u.partner_id = ?'; params.push(partnerId); }
  const [rows] = await pool.query(sql, params);
  return rows.map((r) => r.token);
}

/** Kirim push ke semua perangkat penerima. Token yang tidak berlaku lagi dihapus. */
async function kirim(target, pesan) {
  if (!aktif()) return { terkirim: 0, dihapus: 0 };
  const tokens = await tokenPenerima(target);
  let terkirim = 0;
  const invalid = [];
  for (const t of tokens) {
    try {
      const hasil = await kirimSatu(t, pesan);
      if (hasil === 'ok') terkirim += 1;
      else if (hasil === 'invalid') invalid.push(t);
    } catch (err) {
      logger.warn(`[Push] Gagal mengirim: ${err.message}`);
    }
  }
  if (invalid.length) await pool.query('DELETE FROM device_tokens WHERE token IN (?)', [invalid]);
  return { terkirim, dihapus: invalid.length };
}

/** Daftarkan / perbarui token perangkat untuk user yang login */
async function daftarkan(userId, token, platform = 'android') {
  const t = String(token || '').trim();
  if (t.length < 20 || t.length > 255) return false;
  const p = ['android', 'ios', 'web'].includes(platform) ? platform : 'android';
  await pool.query(
    `INSERT INTO device_tokens (user_id, token, platform) VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE user_id = VALUES(user_id), platform = VALUES(platform), last_seen_at = NOW()`,
    [userId, t, p]
  );
  return true;
}

async function hapus(userId, token) {
  const [res] = await pool.query('DELETE FROM device_tokens WHERE user_id = ? AND token = ?', [userId, String(token || '')]);
  return res.affectedRows > 0;
}

/** Khusus tes: ganti pengiriman FCM dengan fungsi penangkap (null = kembali normal) */
function setTransportUji(fn) { transportUji = fn; }

module.exports = { kirim, daftarkan, hapus, aktif, setTransportUji };
