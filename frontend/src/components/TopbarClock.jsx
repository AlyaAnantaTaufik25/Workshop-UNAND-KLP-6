import { useEffect, useState } from 'react';
import { Clock3, Sun, Sunrise, Sunset, Moon } from 'lucide-react';

const WIB = 'Asia/Jakarta';
const fmtTanggal = new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: WIB });
const fmtJam = new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false, timeZone: WIB });
const jamWIB = d => Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hour12: false, timeZone: WIB }).format(d));

function sapaan(jam) {
  if (jam >= 4 && jam < 11) return { teks: 'Selamat pagi', Icon: Sunrise };
  if (jam >= 11 && jam < 15) return { teks: 'Selamat siang', Icon: Sun };
  if (jam >= 15 && jam < 18) return { teks: 'Selamat sore', Icon: Sunset };
  return { teks: 'Selamat malam', Icon: Moon };
}

/** Sapaan, tanggal, dan jam berjalan (WIB) di bilah atas semua portal */
export default function TopbarClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  const { teks, Icon } = sapaan(jamWIB(now));
  return (
    <div className="tb-clock">
      <span className="tb-clock-greet"><Icon size={15} aria-hidden="true" />{teks}</span>
      <span className="tb-clock-date">{fmtTanggal.format(now)}</span>
      <span className="tb-clock-time" aria-label={`Pukul ${fmtJam.format(now)} WIB`}>
        <Clock3 size={14} aria-hidden="true" />
        <time dateTime={now.toISOString()}>{fmtJam.format(now).replace(/\./g, ':')}</time>
        <small>WIB</small>
      </span>
    </div>
  );
}
