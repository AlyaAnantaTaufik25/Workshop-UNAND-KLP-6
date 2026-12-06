import { systemApi } from '../api';

/**
 * Alamat web publik SERTA dari server (domain produksi, atau IP laptop di jaringan bila dibuka lewat
 * localhost) — dipakai untuk QR & tautan yang dibuka dari HP. Disimpan setelah diambil sekali.
 */
let cache = null;
export function alamatWeb() {
  cache ||= systemApi.health()
    .then(d => String(d?.webUrl || window.location.origin).replace(/\/+$/, ''))
    .catch(() => { cache = null; return window.location.origin; });
  return cache;
}
