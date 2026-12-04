import { History, Bot, ArrowRight } from 'lucide-react';
import useApi from '../hooks/useApi';
import { workshopsApi } from '../api';
import { ErrorNotice } from './RequireRole';
import './RiwayatKegiatan.css';

const PERAN = { humas: 'Humas', mitra: 'Mitra', sekretariat: 'Sekretariat', rektor: 'Rektor', peserta: 'Peserta', sistem: 'Otomatis' };

const formatWaktu = v => {
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return String(v || '');
  return d.toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }) + ' WIB';
};

/**
 * Riwayat perubahan kegiatan (dari log audit): siapa mengubah apa, kapan, dan nilai sebelum → sesudah.
 * Dipakai di detail kegiatan Humas & Mitra.
 */
export default function RiwayatKegiatan({ workshopId }) {
  const { data: items = [], loading, error, reload } = useApi(() => workshopsApi.riwayat(workshopId), [workshopId], []);

  if (loading && !items.length) return <p className="rk-empty">Memuat riwayat…</p>;
  return (
    <div className="rk">
      <ErrorNotice error={error} onRetry={reload} />
      {!error && !items.length && (
        <div className="rk-empty"><History size={20} /> Belum ada riwayat perubahan untuk kegiatan ini.</div>
      )}
      <ol className="rk-list">
        {items.map(it => {
          const sistem = it.peran === 'sistem';
          return (
            <li key={it.id} className={'rk-item' + (sistem ? ' is-system' : '')}>
              <span className="rk-dot" aria-hidden="true">{sistem ? <Bot size={13} /> : <History size={13} />}</span>
              <div className="rk-body">
                <div className="rk-head">
                  <strong>{it.oleh}</strong>
                  <span className="rk-role">{PERAN[it.peran] || it.peran}</span>
                  <time className="rk-time">{formatWaktu(it.waktu)}</time>
                </div>
                <p className="rk-desc">{it.deskripsi}</p>
                {it.perubahan.length > 0 && (
                  <table className="rk-diff">
                    <caption className="rk-sr">Rincian perubahan</caption>
                    <colgroup><col className="rk-c-label" /><col /><col className="rk-c-arrow" /><col /></colgroup>
                    <thead><tr><th scope="col">Data</th><th scope="col">Sebelum</th><th scope="col" aria-label="menjadi" /><th scope="col">Sesudah</th></tr></thead>
                    <tbody>
                      {it.perubahan.map(p => (
                        <tr key={p.field}>
                          <th scope="row">{p.label}</th>
                          <td className="rk-old">{p.dari ?? <em>kosong</em>}</td>
                          <td className="rk-arrow" aria-hidden="true"><ArrowRight size={13} /></td>
                          <td className="rk-new">{p.ke ?? <em>kosong</em>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
