import { CheckCircle2, Clock3, Handshake, Send, X, AlertTriangle, Pencil } from 'lucide-react';
import './persetujuan-mitra.css';

/**
 * Alur kegiatan bermitra (1 atau 2 mitra):
 *   draf Humas → mitra melengkapi & menyetujui → diajukan → Humas menyetujui (tampil ke peserta) / menolak (revisi)
 *
 * role: 'humas' | 'mitra'. myPartnerId: instansi mitra yang sedang login (role mitra).
 */
export default function PersetujuanMitra({ kegiatan, role, myPartnerId = null, busy = false, onEdit, onSetujui, onPublikasikan, onTolak }) {
  if (!kegiatan?.dikelolaMitra) return null;
  const status = kegiatan.status;
  const mitraList = kegiatan.mitraList || [];
  const saya = mitraList.find(m => m.id === myPartnerId);
  const draf = status === 'draft';
  const diajukan = status === 'diajukan';
  const terbit = !draf && !diajukan;

  const judul = draf ? 'Draf — menunggu persetujuan mitra'
    : diajukan ? 'Diajukan — menunggu persetujuan Humas'
      : 'Disetujui & dipublikasikan';
  const Icon = terbit ? CheckCircle2 : draf ? Handshake : Clock3;

  return (
    <section className={`pm-card${terbit ? ' is-done' : ''}`} aria-label="Persetujuan kegiatan bermitra">
      <header className="pm-head">
        <span className="pm-icon"><Icon size={18} /></span>
        <div>
          <p className="pm-title">{judul}</p>
          <p className="pm-sub">
            {role === 'humas'
              ? 'Kegiatan ini dikelola mitra (detail, presensi, template & penerbitan sertifikat). Humas memantau peserta, presensi, sertifikat, dan ulasan.'
              : 'Kedua pihak dapat melengkapi detail. Setiap perubahan mengulang persetujuan agar semua mitra menyetujui isi terbaru.'}
          </p>
        </div>
      </header>

      {kegiatan.catatanRevisi && draf && (
        <div className="pm-revisi" role="note">
          <AlertTriangle size={15} />
          <div><b>Catatan revisi dari Humas:</b> {kegiatan.catatanRevisi}</div>
        </div>
      )}

      <ol className="pm-steps">
        {mitraList.map(m => (
          <li key={m.id} className={m.setujuAt || terbit || diajukan ? 'is-ok' : ''}>
            <span className="pm-dot">{m.setujuAt || terbit || diajukan ? <CheckCircle2 size={14} /> : m.slot}</span>
            <div>
              <strong>{m.nama}{m.id === myPartnerId ? ' (instansi Anda)' : ''}</strong>
              <small>{m.jenis ? `Mitra ${m.jenis}` : 'Mitra'} · {m.setujuAt ? `Menyetujui ${m.setujuAt}` : terbit || diajukan ? 'Menyetujui' : 'Belum menyetujui'}</small>
            </div>
          </li>
        ))}
        <li className={terbit ? 'is-ok' : ''}>
          <span className="pm-dot">{terbit ? <CheckCircle2 size={14} /> : mitraList.length + 1}</span>
          <div>
            <strong>Persetujuan Humas</strong>
            <small>{terbit ? 'Disetujui — tampil untuk peserta' : diajukan ? `Diajukan ${kegiatan.diajukanHumasAt || ''}`.trim() : 'Setelah seluruh mitra menyetujui'}</small>
          </div>
        </li>
      </ol>

      <div className="pm-actions">
        {role === 'mitra' && draf && (
          <>
            <button type="button" className="pm-btn pm-btn--ghost" onClick={onEdit} disabled={busy}><Pencil size={15} /> Lengkapi / Edit Detail</button>
            {saya && !saya.setujuAt && (
              <button type="button" className="pm-btn" onClick={onSetujui} disabled={busy}><Send size={15} /> Setujui & Ajukan</button>
            )}
            {saya?.setujuAt && <span className="pm-note">Instansi Anda sudah menyetujui. Menunggu mitra lainnya.</span>}
          </>
        )}
        {role === 'mitra' && diajukan && <span className="pm-note">Menunggu Humas menyetujui. Detail tidak dapat diubah selama ditinjau.</span>}
        {role === 'humas' && diajukan && (
          <>
            <button type="button" className="pm-btn" onClick={onPublikasikan} disabled={busy}><CheckCircle2 size={15} /> Setujui & Publikasikan</button>
            <button type="button" className="pm-btn pm-btn--danger" onClick={onTolak} disabled={busy}><X size={15} /> Tolak dengan Catatan</button>
          </>
        )}
        {role === 'humas' && draf && <span className="pm-note">Menunggu seluruh mitra melengkapi & menyetujui draf.</span>}
      </div>
    </section>
  );
}
