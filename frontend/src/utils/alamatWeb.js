import { systemApi } from '../api';

let cache = null;
export function alamatWeb() {
  cache ||= systemApi.health()
    .then(d => String(d?.webUrl || window.location.origin).replace(/\/+$/, ''))
    .catch(() => { cache = null; return window.location.origin; });
  return cache;
}
