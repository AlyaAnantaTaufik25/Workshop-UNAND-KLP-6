import { useState } from 'react';
import { AlertTriangle, FileText, LoaderCircle, Paperclip, Users } from 'lucide-react';
import FbModal from './FbModal';
import { registrationsApi } from '../api';
import { toast } from './Dialog';
import './JawabanPeserta.css';

/** Penanda singkat di tabel peserta: rombongan & status formulir */
export function LabelPendaftaran({ peserta, adaForm }) {
  if (!peserta) return null;
  return <>
    {peserta.rombongan && <span className="jp-tag" title={`Rombongan ${peserta.rombongan.nama}${peserta.rombongan.ketua ? ` · ketua ${peserta.rombongan.ketua}` : ''}`}><Users size={11} />{peserta.rombongan.nama}</span>}
    {adaForm && peserta.formBelumLengkap && (peserta.registrationStatus ?? 'terdaftar') === 'terdaftar' && <span className="jp-tag is-kurang" title="Ada pertanyaan wajib yang belum dijawab"><AlertTriangle size={11} />Form belum lengkap</span>}
  </>;
}

/** Tombol "Jawaban" + modal jawaban formulir pendaftaran seorang peserta (Humas/Mitra) */
export function TombolJawaban({ peserta, className = '' }) {
  const [buka, setBuka] = useState(false);
  if (!peserta) return null;
  const n = (peserta.jawaban || []).length;
  return <>
    <button type="button" className={`jp-tombol ${className}`} onClick={() => setBuka(true)} title="Lihat jawaban formulir pendaftaran"><FileText size={13} />Jawaban{n ? ` (${n})` : ''}</button>
    {buka && <JawabanPesertaModal peserta={peserta} onClose={() => setBuka(false)} />}
  </>;
}

export default function JawabanPesertaModal({ peserta, onClose }) {
  const [unduh, setUnduh] = useState(null);
  const jawaban = peserta.jawaban || [];
  const buka = async j => {
    setUnduh(j.questionId);
    try { await registrationsApi.berkas(peserta.registrationId || peserta.id, j.questionId, j.berkas.nama); }
    catch (err) { toast(err?.message || 'Berkas tidak dapat diunduh.', { tone: 'error' }); }
    finally { setUnduh(null); }
  };
  return (
    <FbModal title="Jawaban Formulir Pendaftaran" subtitle={`${peserta.nama}${peserta.email ? ` · ${peserta.email}` : ''}`} onClose={onClose}
      footer={<button type="button" className="fb-btn fb-btn--ghost" onClick={onClose}>Tutup</button>}>
      {peserta.rombongan && <p className="jp-rombongan"><Users size={14} />Didaftarkan dalam rombongan <strong>{peserta.rombongan.nama}</strong>{peserta.rombongan.ketua ? <> · ketua {peserta.rombongan.ketua}</> : null}</p>}
      {peserta.formBelumLengkap && <p className="jp-kurang"><AlertTriangle size={14} />Peserta belum menjawab semua pertanyaan wajib.</p>}
      {jawaban.length === 0 ? <p className="jp-kosong">Belum ada jawaban.</p> : (
        <dl className="jp-daftar">
          {jawaban.map(j => (
            <div key={j.questionId}>
              <dt>{j.label}</dt>
              <dd>{j.berkas
                ? <button type="button" className="jp-berkas" onClick={() => buka(j)} disabled={unduh === j.questionId}>{unduh === j.questionId ? <LoaderCircle size={14} className="jp-spin" /> : <Paperclip size={14} />}{j.berkas.nama}</button>
                : j.jawaban || <span className="jp-muted">—</span>}</dd>
            </div>
          ))}
        </dl>
      )}
    </FbModal>
  );
}
