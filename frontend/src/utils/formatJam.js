export function formatJamKetik(raw, sebelumnya = '') {
  let digit = String(raw || '').replace(/\D/g, '').slice(0, 4);
  if (!digit) return '';
  if (Number(digit[0]) > 2) digit = `0${digit}`.slice(0, 4);
  let jam = digit.slice(0, 2);
  if (jam.length === 2 && Number(jam) > 23) jam = '23';
  let menit = digit.slice(2, 4);
  if (menit.length === 1 && Number(menit) > 5) menit = `0${menit}`;
  if (menit.length === 2 && Number(menit) > 59) menit = '59';
  const menghapus = String(raw || '').length < String(sebelumnya || '').length;
  if (jam.length < 2) return jam;
  if (!menit) return menghapus ? jam : `${jam}:`;
  return `${jam}:${menit}`;
}

export function lengkapiJam(nilai) {
  const v = formatJamKetik(nilai);
  if (!v) return '';
  const [jam, menit = ''] = v.split(':');
  return `${jam.padStart(2, '0')}:${menit.padEnd(2, '0')}`;
}

export const jamValid = v => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(v || ''));
