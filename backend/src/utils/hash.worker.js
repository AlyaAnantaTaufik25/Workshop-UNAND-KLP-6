/** Worker thread untuk hash.util.js: menjalankan bcrypt (sinkron) di luar event loop utama */
const { parentPort } = require('worker_threads');
const bcrypt = require('bcryptjs');

parentPort.on('message', ({ id, op, a, b }) => {
  try {
    const hasil = op === 'hash' ? bcrypt.hashSync(a, b) : bcrypt.compareSync(a, b);
    parentPort.postMessage({ id, hasil });
  } catch (err) {
    parentPort.postMessage({ id, error: err.message });
  }
});
