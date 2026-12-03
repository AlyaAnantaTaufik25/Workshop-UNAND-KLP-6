import { useRef, useState } from 'react';
import { X, Download, FileSpreadsheet, Upload, CheckCircle2, AlertTriangle, LoaderCircle, Info } from 'lucide-react';
import { partnersApi, usersApi } from '../../../api';
import { downloadUserTemplate, parseUserFile } from '../../../utils/userImport';

// Ketentuan inti (lengkapnya ada di sheet Petunjuk pada template)
const KETENTUAN = ['Email harus unik', 'Mahasiswa wajib isi NIM', 'Mitra wajib isi instansi terdaftar', 'Maks. 500 baris', 'Sandi awal: password123'];
import './impor-pengguna.css';

/**
 * Impor akun pengguna dari Excel (Humas):
 *  1. Ketentuan + unduh template  2. Unggah & periksa (server memvalidasi tiap baris)  3. Hasil impor
 */
export default function ImporPenggunaModal({ onClose, onDone }) {
  const [step, setStep] = useState('awal'); // awal | periksa | selesai
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [file, setFile] = useState(null);
  const [rows, setRows] = useState([]);
  const [cek, setCek] = useState(null);
  const [hasil, setHasil] = useState(null);
  const [drag, setDrag] = useState(false);
  const inputRef = useRef(null);

  const unduhTemplate = async () => {
    setBusy('template');
    setError('');
    try {
      const partners = await partnersApi.list().catch(() => []);
      const list = (Array.isArray(partners) ? partners : partners?.items || []).map(p => p.nama || p.name).filter(Boolean);
      await downloadUserTemplate(list);
    } catch (err) {
      setError(err.message || 'Template gagal dibuat.');
    } finally {
      setBusy('');
    }
  };

  const pilihBerkas = async f => {
    if (!f) return;
    setBusy('baca');
    setError('');
    setCek(null);
    try {
      const data = await parseUserFile(f);
      setFile(f);
      setRows(data);
      // Validasi di server (aturan sama dengan saat menyimpan), tanpa menyimpan
      setCek(await usersApi.importUsers(data, true));
      setStep('periksa');
    } catch (err) {
      setError(err.message || 'Berkas tidak dapat dibaca.');
    } finally {
      setBusy('');
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const impor = async () => {
    setBusy('impor');
    setError('');
    try {
      const res = await usersApi.importUsers(rows, false);
      setHasil(res);
      setStep('selesai');
      if (res.berhasil) onDone?.();
    } catch (err) {
      setError(err.message || 'Impor gagal.');
    } finally {
      setBusy('');
    }
  };

  const ulang = () => { setStep('awal'); setFile(null); setRows([]); setCek(null); setHasil(null); setError(''); };
  const daftar = (hasil || cek)?.hasil || [];

  return (
    <div className="modal-overlay" onClick={() => !busy && onClose()}>
      <div className="modal-box ip-box" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="ip-title">
        <div className="modal-header">
          <div>
            <h2 className="modal-header-title" id="ip-title">Impor Pengguna dari Excel</h2>
          </div>
          <button className="modal-close-btn" onClick={onClose} disabled={!!busy} aria-label="Tutup"><X size={16} /></button>
        </div>

        <ol className="ip-steps" aria-label="Langkah impor">
          {[['awal', 'Unggah'], ['periksa', 'Periksa data'], ['selesai', 'Hasil']].map(([k, label], i) => (
            <li key={k} className={step === k ? 'is-current' : (['awal', 'periksa', 'selesai'].indexOf(step) > i ? 'is-done' : '')}>
              <span>{i + 1}</span>{label}
            </li>
          ))}
        </ol>

        <div className="modal-body ip-body">
          {error && <p className="ip-error" role="alert"><AlertTriangle size={15} />{error}</p>}

          {step === 'awal' && (
            <>
              <div className="ip-flow">
                <section className="ip-flow-card">
                  <span className="ip-flow-no">1</span>
                  <span className="ip-template-icon"><FileSpreadsheet size={22} /></span>
                  <strong>Unduh template</strong>
                  <p>Isi data di sheet <b>Data Pengguna</b>. Pilihan peran & instansi sudah tersedia.</p>
                  <button type="button" className="ui-btn ui-btn--secondary" onClick={unduhTemplate} disabled={!!busy}>
                    {busy === 'template' ? <LoaderCircle size={15} className="ip-spin" /> : <Download size={15} />}Unduh Template
                  </button>
                </section>
                <label
                  className={`ip-flow-card ip-drop${drag ? ' is-drag' : ''}`}
                  onDragOver={e => { e.preventDefault(); setDrag(true); }}
                  onDragLeave={() => setDrag(false)}
                  onDrop={e => { e.preventDefault(); setDrag(false); pilihBerkas(e.dataTransfer.files?.[0]); }}
                >
                  <span className="ip-flow-no">2</span>
                  <input ref={inputRef} type="file" accept=".xlsx" hidden onChange={e => pilihBerkas(e.target.files?.[0])} disabled={!!busy} />
                  <span className="ip-template-icon ip-template-icon--soft">{busy === 'baca' ? <LoaderCircle size={22} className="ip-spin" /> : <Upload size={22} />}</span>
                  <strong>{busy === 'baca' ? 'Memeriksa berkas…' : 'Unggah berkas'}</strong>
                  <p>Klik atau seret file .xlsx yang sudah diisi ke sini.</p>
                </label>
              </div>

              <ul className="ip-chips" aria-label="Ketentuan singkat">
                {KETENTUAN.map(k => <li key={k}><Info size={13} />{k}</li>)}
              </ul>

              <details className="ip-example">
                <summary>Lihat contoh pengisian</summary>
                <div className="ip-table-wrap">
                  <table className="ip-table">
                    <thead><tr><th>Nama Lengkap *</th><th>Email *</th><th>Peran *</th><th>Jenis Peserta</th><th>NIM</th><th>Instansi Mitra</th></tr></thead>
                    <tbody>
                      <tr><td>Rahmat Hidayat</td><td>rahmat.hidayat@student.unand.ac.id</td><td>Peserta</td><td>Mahasiswa</td><td>2211522001</td><td>—</td></tr>
                      <tr><td>Siti Aminah</td><td>siti.aminah@gmail.com</td><td>Peserta</td><td>Umum</td><td>—</td><td>—</td></tr>
                      <tr><td>Andi Pratama</td><td>andi.pratama@semenpadang.co.id</td><td>Mitra</td><td>—</td><td>—</td><td>PT Semen Padang</td></tr>
                    </tbody>
                  </table>
                </div>
              </details>
            </>
          )}

          {step !== 'awal' && (
            <>
              <div className="ip-summary">
                <div><span>Berkas</span><strong title={file?.name}>{file?.name}</strong></div>
                <div className="is-ok"><span>{step === 'selesai' ? 'Berhasil diimpor' : 'Siap diimpor'}</span><strong>{(hasil || cek)?.berhasil ?? 0}</strong></div>
                <div className={(hasil || cek)?.gagal ? 'is-bad' : ''}><span>{step === 'selesai' ? 'Dilewati' : 'Bermasalah'}</span><strong>{(hasil || cek)?.gagal ?? 0}</strong></div>
              </div>
              {step === 'selesai' && hasil?.berhasil > 0 && (
                <p className="ip-success"><CheckCircle2 size={16} /><span>{hasil.berhasil} akun dibuat dengan kata sandi bawaan <b>password123</b>. Pengguna wajib menggantinya saat pertama masuk.</span></p>
              )}
              <div className="ip-table-wrap ip-result">
                <table className="ip-table">
                  <thead><tr><th>Baris</th><th>Nama</th><th>Email</th><th>Keterangan</th></tr></thead>
                  <tbody>
                    {daftar.map(r => (
                      <tr key={`${r.baris}-${r.email}`} className={r.ok ? '' : 'is-bad'}>
                        <td>{r.baris}</td>
                        <td>{r.nama || '—'}</td>
                        <td>{r.email || '—'}</td>
                        <td>{r.ok
                          ? <span className="ip-tag ip-tag--ok"><CheckCircle2 size={13} />{step === 'selesai' ? 'Dibuat' : 'Valid'}</span>
                          : <span className="ip-tag ip-tag--bad"><AlertTriangle size={13} />{r.alasan}</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {step === 'periksa' && cek?.gagal > 0 && (
                <p className="ip-note">Baris bermasalah akan dilewati. Perbaiki di Excel lalu unggah ulang bila ingin mengimpornya juga.</p>
              )}
            </>
          )}
        </div>

        <div className="modal-footer">
          {step === 'awal' && <button className="modal-btn modal-btn-batal" onClick={onClose}>Tutup</button>}
          {step === 'periksa' && (
            <>
              <button className="modal-btn modal-btn-batal" onClick={ulang} disabled={!!busy}>Ganti Berkas</button>
              <button className="modal-btn modal-btn-publish" onClick={impor} disabled={!!busy || !cek?.berhasil}>
                {busy === 'impor' ? 'Mengimpor…' : `Impor ${cek?.berhasil || 0} Pengguna`}
              </button>
            </>
          )}
          {step === 'selesai' && (
            <>
              <button className="modal-btn modal-btn-batal" onClick={ulang}>Impor Berkas Lain</button>
              <button className="modal-btn modal-btn-publish" onClick={onClose}>Selesai</button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
