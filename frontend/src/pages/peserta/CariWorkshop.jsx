import { useEffect, useMemo, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { CalendarDays, Clock3, MapPin, Search, SearchX, Sparkles, Users } from 'lucide-react';
import { workshopsApi } from '../../api';
import { getWorkshopImage, getWorkshopLocation, handleWorkshopImageError } from './data';
import { EmptyState, Status } from './components';
import { getRegistrationState, registrationStates } from './workshopStates';
import Select from '../../components/Select';
import useUrlState from '../../hooks/useUrlState';
import { hariIniWIB } from '../../utils/presensiManual';

/** Label penanda di atas foto kartu: sisa kursi sedikit & pendaftaran segera ditutup */
function urgencyBadges(workshop, canRegister) {
  const out = [];
  if (!canRegister) return out;
  if (workshop.capacity != null && workshop.remaining <= 0) out.push({ tone: 'full', text: 'Kuota penuh' });
  else if (workshop.capacity != null && workshop.remaining <= 10) out.push({ tone: 'hot', text: `Sisa ${workshop.remaining} kursi` });
  if (workshop.penutupan) {
    const sisaHari = Math.round((Date.parse(`${workshop.penutupan}T00:00:00Z`) - Date.parse(`${hariIniWIB()}T00:00:00Z`)) / 86400000);
    if (sisaHari === 0) out.push({ tone: 'warn', text: 'Ditutup hari ini' });
    else if (sisaHari > 0 && sisaHari <= 7) out.push({ tone: 'warn', text: `Tutup ${sisaHari} hari lagi` });
  }
  return out;
}

export default function CariWorkshop() {
  const { workshops, registrations } = useOutletContext();
  const [search, setSearch] = useUrlState('q');
  const [theme, setTheme] = useUrlState('tema');
  const [kind, setKind] = useUrlState('jenis');
  const [date, setDate] = useUrlState('tanggal');
  const [mode, setMode] = useUrlState('mode');
  const [status, setStatus] = useUrlState('status');
  const [adaKuota, setAdaKuota] = useUrlState('kuota');
  const [rekomendasi, setRekomendasi] = useState([]);

  // Rekomendasi dari server: kategori yang pernah diikuti & jenis peserta
  useEffect(() => {
    let aktif = true;
    workshopsApi.rekomendasi({ limit: 3 })
      .then(res => { if (aktif) setRekomendasi(res?.items || []); })
      .catch(() => { /* rekomendasi opsional */ });
    return () => { aktif = false; };
  }, []);

  const available = workshops.filter(workshop => !workshop.completed);

  // Tanggal hari ini (WIB) dihitung sekali per kunjungan halaman
  const [today] = useState(() => new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Jakarta' })));
  const filtered = useMemo(() => available.filter(workshop => {
    const matchSearch = `${workshop.title} ${workshop.speaker}`.toLocaleLowerCase('id-ID').includes(search.trim().toLocaleLowerCase('id-ID'));
    const day = new Date(`${workshop.isoDate}T12:00:00`);
    const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const end = new Date(start);
    end.setDate(end.getDate() + (7 - (start.getDay() + 6) % 7));
    const nextMonth = new Date(today.getFullYear(), today.getMonth() + 1, 1);
    const matchDate = !date
      || (date === 'week' ? day >= start && day < end
        : date === 'next-month' ? day.getMonth() === nextMonth.getMonth() && day.getFullYear() === nextMonth.getFullYear()
          : date === 'upcoming' ? day >= start
            : day.getMonth() === today.getMonth() && day.getFullYear() === today.getFullYear());
    const matchKuota = !adaKuota || (workshop.status !== 'dibatalkan' && (workshop.capacity == null || workshop.remaining > 0));
    const registrationState = getRegistrationState(workshop, registrations.find(item => item.workshopId === workshop.id));
    return matchSearch && (!theme || workshop.theme === theme) && (!kind || workshop.kind === kind) && matchDate && matchKuota
      && (!mode || workshop.mode === mode) && (!status || registrationState === status);
  }), [available, registrations, search, theme, kind, date, mode, status, adaKuota, today]);

  const adaFilter = Boolean(search || theme || kind || date || mode || status || adaKuota);
  const reset = () => { setSearch(''); setTheme(''); setKind(''); setDate(''); setMode(''); setStatus(''); setAdaKuota(''); };
  const kartuRekomendasi = rekomendasi
    .map(r => ({ w: workshops.find(w => w.slug === r.slug || String(w.id) === String(r.id)), alasan: r.alasanRekomendasi }))
    .filter(x => x.w);

  const renderCard = (workshop) => {
    const state = registrationStates[getRegistrationState(workshop, registrations.find(item => item.workshopId === workshop.id))];
    return (
    <article className="peserta-workshop-card" key={workshop.id}>
      <div className="peserta-card-media">
        <img src={getWorkshopImage(workshop)} alt={`Suasana kegiatan ${workshop.title}`} loading="lazy" onError={handleWorkshopImageError} />
        <div className="peserta-card-badges">
          {urgencyBadges(workshop, state.canRegister).map(b => <span key={b.text} className={`peserta-urgency peserta-urgency--${b.tone}`}>{b.text}</span>)}
        </div>
      </div>
      <div className="peserta-card-body">
        <div className="peserta-card-meta">
          <div className="peserta-card-context">
            <span className="peserta-card-theme">{workshop.theme}</span>
          </div>
          <Status tone={state.tone}>{state.label}</Status>
        </div>
        <h3>{workshop.title}</h3>
        <div className="peserta-facts">
          <p><CalendarDays size={17} /><span>{workshop.date} &middot; {workshop.time}</span></p>
          <p><MapPin size={17} /><span>{getWorkshopLocation(workshop)}</span></p>
          <p><Users size={17} /><span>{workshop.capacity == null ? 'Kuota tidak terbatas' : workshop.remaining > 0 ? `${workshop.remaining} kursi tersisa` : 'Kuota penuh'}</span></p>
          {workshop.capacity > 0 && (
            <div className="peserta-quota" role="img" aria-label={`Terisi ${Math.min(100, Math.round(((workshop.capacity - workshop.remaining) / workshop.capacity) * 100))}%`}>
              <span style={{ width: `${Math.min(100, Math.round(((workshop.capacity - workshop.remaining) / workshop.capacity) * 100))}%` }} className={workshop.remaining <= 10 ? 'is-hot' : ''} />
            </div>
          )}
          {workshop.mode === 'online' && <p className="peserta-link-timing"><Clock3 size={17} /><span>Link pertemuan tersedia dan dikirim H-1.</span></p>}
        </div>
        <Link className="peserta-button peserta-button--secondary" to={`/peserta/workshop/${workshop.id}`}>Lihat Detail</Link>
      </div>
    </article>
  );
  };

  return (
    <div className="peserta-stack">
      <section className="peserta-intro">
        <h2>Temukan workshop untuk berkembang</h2>
        <p>Jelajahi kegiatan terbaru dari Universitas Andalas dan mitra.</p>
      </section>

      {/* Filter Bar */}
      <section className="peserta-filterbar" aria-label="Filter workshop">
        <label className="peserta-searchbox">
          <Search size={20} />
          <input
            type="search"
            aria-label="Cari judul atau pemateri"
            placeholder="Cari judul atau pemateri..."
            value={search}
            onChange={event => setSearch(event.target.value)}
          />
        </label>
        <Select aria-label="Kategori workshop" value={theme} onChange={event => setTheme(event.target.value)}>
          <option value="">Semua kategori</option>
          {[...new Set(available.map(workshop => workshop.theme).filter(Boolean))].sort().map(value => <option key={value}>{value}</option>)}
        </Select>
        <Select aria-label="Jenis kegiatan" value={kind} onChange={event => setKind(event.target.value)}>
          <option value="">Semua jenis</option>
          {[...new Set(available.map(workshop => workshop.kind).filter(Boolean))].sort().map(value => <option key={value}>{value}</option>)}
        </Select>
        <Select aria-label="Kategori mode pelaksanaan" value={mode} onChange={event => setMode(event.target.value)}>
          <option value="">Semua mode</option>
          <option value="offline">Offline (Tatap Muka)</option>
          <option value="online">Online (Daring)</option>
        </Select>
        <Select aria-label="Tanggal workshop" value={date} onChange={event => setDate(event.target.value)}>
          <option value="">Semua tanggal</option>
          <option value="week">Minggu ini</option>
          <option value="month">Bulan ini</option>
          <option value="next-month">Bulan depan</option>
          <option value="upcoming">Mulai hari ini dst.</option>
        </Select>
        <Select aria-label="Status pendaftaran" value={status} onChange={event => setStatus(event.target.value)}>
          <option value="">Semua status</option>
          {Object.entries(registrationStates).map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}
        </Select>
        <label className="peserta-filter-check">
          <input type="checkbox" checked={Boolean(adaKuota)} onChange={event => setAdaKuota(event.target.checked ? '1' : '')} />
          Masih ada kuota
        </label>
        {adaFilter && <button type="button" className="peserta-filter-reset" onClick={reset}>Reset</button>}
      </section>

      {!adaFilter && kartuRekomendasi.length > 0 && (
        <section className="peserta-rekomendasi" aria-label="Rekomendasi untuk Anda">
          <div className="peserta-section-line">
            <h2><Sparkles size={18} /> Rekomendasi untuk Anda</h2>
          </div>
          <div className="peserta-workshop-grid">
            {kartuRekomendasi.map(({ w, alasan }) => (
              <div key={`rek-${w.id}`} className="peserta-rekomendasi-item">
                <p className="peserta-rekomendasi-alasan">{alasan}</p>
                {renderCard(w)}
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="peserta-section-line">
        <h2>{mode === 'online' ? 'Workshop Online' : mode === 'offline' ? 'Workshop Offline' : 'Workshop tersedia'}</h2>
        <span aria-live="polite">{filtered.length} kegiatan</span>
      </div>
      {filtered.length ? (
        <div className="peserta-workshop-grid">
          {filtered.map(renderCard)}
        </div>
      ) : (
        <EmptyState
          icon={SearchX}
          title="Workshop tidak ditemukan"
          action={<button className="peserta-button peserta-button--secondary" onClick={reset}>Reset Filter</button>}
        >
          Coba kata kunci, kategori, tema, atau tanggal yang berbeda.
        </EmptyState>
      )}
    </div>
  );
}
