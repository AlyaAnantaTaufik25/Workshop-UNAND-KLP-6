import { CheckCircle2, Clock3, Handshake, Send, X, AlertTriangle, Pencil, Ban } from 'lucide-react';
import './persetujuan-mitra.css';

/**
 * Alur kegiatan bermitra (1 atau 2 mitra):
 *   Mitra membuat kegiatan → (kolaborasi mitra lain) mitra kedua meninjau, mengedit, lalu klik "Buat Kegiatan"
 *   → diajukan ke Humas → Humas menerima (tampil ke peserta) / menolak (tidak dipublikasikan).
 *   Draf buatan Humas tetap didukung: seluruh mitra melengkapi & menyetujui lalu diajukan.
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
  const ditolak = status === 'ditolak';
  const terbit = !draf && !diajukan && !ditolak;
  const dariMitra = kegiatan.sumber === 'Mitra';
  const pembuat = dariMitra ? mitraList[0] : null;

  const judul = ditolak ? 'Ditolak Humas — tidak dipublikasikan'
    : draf ? (dariMitra ? 'Menunggu peninjauan mitra kolaborasi' : 'Draf — menunggu persetujuan mitra')
      : diajukan ? 'Diajukan — menunggu keputusan Humas'
        : 'Diterima Humas & dipublikasikan';
  const Icon = ditolak ? Ban : terbit ? CheckCircle2 : draf ? Handshake : Clock3;

  const sub = ditolak
    ? (role === 'humas'
      ? 'Kegiatan tidak tampil ke peserta. Mitra sudah diberi notifikasi beserta alasan penolakan.'
      : 'Humas menolak pengajuan ini sehingga kegiatan tidak dipublikasikan ke peserta.')
    : role === 'humas'
    ? (dariMitra
      ? `Kegiatan diajukan oleh ${pembuat?.nama || 'mitra'}. Terima agar tampil di halaman peserta, atau tolak bila tidak sesuai.`
      : 'Kegiatan bermitra: mitra menyiapkan detail & sertifikat, Humas membuka absensi dan memantau rekap.')
    : draf
      ? (saya && pembuat && saya.id !== pembuat.id
        ? `${pembuat.nama} mengajak instansi Anda berkolaborasi. Tinjau & edit bila perlu, lalu klik "Buat Kegiatan" untuk mengajukannya ke Humas.`
        : 'Kedua pihak dapat melengkapi detail. Perubahan oleh satu mitra mengulang persetujuan mitra tersebut.')
      : 'Absensi dibuka oleh Humas; mitra dapat melihat rekap, mencatat presensi manual, dan menandai kegiatan selesai.';

  return (
    <section className={`pm-card${terbit ? ' is-done' : ''}${ditolak ? ' is-rejected' : ''}`} aria-label="Persetujuan kegiatan bermitra">
      <header className="pm-head">
        <span className="pm-icon"><Icon size={18} /></span>
        <div>
          <p className="pm-title">{judul}</p>
          <p className="pm-sub">{sub}</p>
        </div>
      </header>

      {kegiatan.catatanRevisi && (draf || ditolak) && (
        <div className="pm-revisi" role="note">
          <AlertTriangle size={15} />
          <div><b>{ditolak ? 'Alasan penolakan Humas' : 'Catatan revisi dari Humas'}:</b> {kegiatan.catatanRevisi}</div>
        </div>
      )}

      <ol className="pm-steps">
        {mitraList.map(m => {
          const ok = m.setujuAt || terbit || diajukan || ditolak;
          return (
            <li key={m.id} className={ok ? 'is-ok' : ''}>
              <span className="pm-dot">{ok ? <CheckCircle2 size={14} /> : m.slot}</span>
              <div>
                <strong>{m.nama}{m.id === myPartnerId ? ' (instansi Anda)' : ''}</strong>
                <small>
                  {dariMitra && m.slot === 1 ? 'Pembuat kegiatan' : m.jenis ? `Mitra ${m.jenis}` : 'Mitra'}
                  {' · '}
                  {m.setujuAt ? `Menyetujui ${m.setujuAt}` : ok ? 'Menyetujui' : 'Belum meninjau'}
                </small>
              </div>
            </li>
          );
        })}
        <li className={terbit ? 'is-ok' : ditolak ? 'is-bad' : ''}>
          <span className="pm-dot">{terbit ? <CheckCircle2 size={14} /> : ditolak ? <X size={14} /> : mitraList.length + 1}</span>
          <div>
            <strong>Keputusan Humas</strong>
            <small>
              {terbit ? 'Diterima — tampil untuk peserta'
                : ditolak ? `Ditolak ${kegiatan.ditolakAt || ''}`.trim()
                  : diajukan ? `Diajukan ${kegiatan.diajukanHumasAt || ''}`.trim()
                    : 'Setelah seluruh mitra menyetujui'}
            </small>
          </div>
        </li>
      </ol>

      <div className="pm-actions">
        {role === 'mitra' && draf && (
          <>
            <button type="button" className="pm-btn pm-btn--ghost" onClick={onEdit} disabled={busy}><Pencil size={15} /> Tinjau / Edit Detail</button>
            {saya && !saya.setujuAt && (
              <button type="button" className="pm-btn" onClick={onSetujui} disabled={busy}><Send size={15} /> Buat Kegiatan</button>
            )}
            {saya?.setujuAt && <span className="pm-note">Instansi Anda sudah menyetujui. Menunggu mitra kolaborasi menekan "Buat Kegiatan".</span>}
          </>
        )}
        {role === 'mitra' && diajukan && <span className="pm-note">Menunggu Humas menerima atau menolak. Detail tidak dapat diubah selama ditinjau.</span>}
        {role === 'mitra' && ditolak && <span className="pm-note">Kegiatan tidak dipublikasikan ke peserta. Buat kegiatan baru bila ingin mengajukan ulang.</span>}
        {role === 'humas' && diajukan && (
          <>
            <button type="button" className="pm-btn" onClick={onPublikasikan} disabled={busy}><CheckCircle2 size={15} /> Terima & Publikasikan</button>
            <button type="button" className="pm-btn pm-btn--danger" onClick={onTolak} disabled={busy}><X size={15} /> Tolak</button>
          </>
        )}
        {role === 'humas' && draf && <span className="pm-note">Menunggu seluruh mitra meninjau & menyetujui sebelum diajukan ke Humas.</span>}
      </div>
    </section>
  );
}
