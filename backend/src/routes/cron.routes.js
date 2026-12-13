const crypto = require('crypto');
const express = require('express');
const scheduler = require('../services/scheduler.service');

const router = express.Router();

function kunciCocok(dikirim, rahasia) {
  const a = Buffer.from(String(dikirim || ''));
  const b = Buffer.from(String(rahasia));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function jalankan(req, res) {
  const rahasia = process.env.CRON_SECRET;
  if (!rahasia || rahasia.length < 16) return res.status(404).json({ success: false, message: 'Tidak ditemukan' });
  if (!kunciCocok(req.get('x-cron-key') || req.query.key, rahasia)) {
    return res.status(401).json({ success: false, message: 'Kunci cron tidak valid' });
  }
  const semua = req.query.semua === '1' || req.query.semua === 'true';
  const hasil = await scheduler.runDue({ semua });
  const gagal = hasil.hasil.filter((h) => !h.ok).length;
  return res.json({ success: gagal === 0, message: hasil.dilewati ? hasil.alasan : `${hasil.hasil.length} tugas dijalankan, ${gagal} gagal`, data: hasil });
}

router.get('/run', (req, res, next) => jalankan(req, res).catch(next));
router.post('/run', (req, res, next) => jalankan(req, res).catch(next));

module.exports = router;
