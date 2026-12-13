const store = new Map();
let generasi = 0;

const umur = () => {
  const v = process.env.KATALOG_CACHE_MS;
  if (v !== undefined && v !== '') return Math.max(0, Number(v) || 0);
  return process.env.NODE_ENV === 'test' ? 0 : 3000;
};

async function ambil(kunci, muat) {
  const ttl = umur();
  if (!ttl) return muat();
  const ada = store.get(kunci);
  if (ada && ada.sampai > Date.now()) return ada.janji;
  const gen = generasi;
  const janji = muat();
  store.set(kunci, { janji, sampai: Date.now() + ttl });
  try {
    return await janji;
  } catch (err) {
    if (store.get(kunci)?.janji === janji) store.delete(kunci);
    throw err;
  } finally {
    if (gen !== generasi && store.get(kunci)?.janji === janji) store.delete(kunci);
  }
}

function bersihkan() {
  generasi++;
  store.clear();
}

module.exports = { ambil, bersihkan, umur };
