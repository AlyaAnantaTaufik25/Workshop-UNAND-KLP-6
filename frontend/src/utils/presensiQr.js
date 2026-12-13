export const presensiLink = (slug, token, base = window.location.origin) =>
  `${base}/peserta/workshop-saya?presensi=${encodeURIComponent(slug)}&kode=${encodeURIComponent(token)}`;

export function parsePresensiQr(text) {
  const raw = String(text || '').trim();
  try {
    const url = new URL(raw);
    return { code: url.searchParams.get('kode') || '', workshop: url.searchParams.get('presensi') || '' };
  } catch {
    return { code: raw.slice(0, 128), workshop: '' };
  }
}
