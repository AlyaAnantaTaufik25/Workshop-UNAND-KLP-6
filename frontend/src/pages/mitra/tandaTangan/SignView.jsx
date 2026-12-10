import { useState } from 'react';
import {
  ArrowLeft,
  X,
  Check,
  PenTool,
  Eraser,
  Upload,
} from 'lucide-react';
import { SignatureCanvas } from './shared';
import SubmissionPdfPreview from '../../../components/SubmissionPdfPreview';
import '../mitra-static.css';
import PasswordInput from '../../../components/PasswordInput';
import StempelPicker from '../../../components/StempelPicker';
import PosisiTtdEditor from '../../../components/PosisiTtdEditor';
import { siapkanGambarTandaTangan } from '../../../utils/gambarTtd';
import { toast } from '../../../components/Dialog';

/** Tampilan dipisah dari TandaTanganMitra.jsx */
export default function SignView({ penandatangan, setPenandatangan, posisiTtd, setPosisiTtd, currentMitra, color, setSignPin, setLineWidth, signPinError, setTool, selectedItem, tool, canvasRef, handleProsesTTE, signPin, lineWidth, setColor, stampImg, setViewMode, setStampImg }) {
  // Stempel baru bisa dipakai setelah ada tanda tangan (manual / unggah)
  const [adaTtd, setAdaTtd] = useState(false);
  const stempelAktif = adaTtd ? stampImg : null;
  const isSignedMitra =
    selectedItem.statusTandaTangan === 'diterbitkan' ||
    selectedItem.statusTandaTangan === 'sudah-ditandatangani' ||
    ['menunggu-mitra-lain', 'menunggu-sekretariat', 'menunggu-rektor', 'siap-dikirim'].includes(selectedItem.statusTandaTangan) ||
    selectedItem.statusTandaTangan === 'selesai';

  return (
    <div className="mitra-stack">

      {/* Header */}
      <div className="ix-ef3e5cd">
        <div>
          <h2 className="ix-2736f7e">Tanda Tangan Sertifikat</h2>
          <p className="ix-9f4e9eb">
            Tandatangani template sertifikat: <strong>{selectedItem.namaKegiatan}</strong> ({selectedItem.jumlahSertifikat} peserta hadir)
          </p>
        </div>
        <span style={{
          fontSize: 12,
          fontWeight: 700,
          padding: '4px 10px',
          borderRadius: 20,
          background: isSignedMitra ? '#DCFCE7' : '#FEF3C7',
          color: isSignedMitra ? '#15803d' : '#B45309',
        }}>
          {isSignedMitra ? 'Sudah Ditandatangani' : 'Belum Ditandatangani'}
        </span>
      </div>

      {/* Two-column layout */}
      <div className="ix-342022f">

        {/* LEFT: Real PDF Preview + Signature Canvas + tools */}
        <div className="ix-6479258">
          <div className="ix-f2053a4">
            Pratinjau Dokumen Sertifikat
          </div>
          <div style={{ padding: 16, background: '#f8faf9', borderBottom: '1px solid #E5E7EB' }}>
            <SubmissionPdfPreview
              submissionId={selectedItem.id}
              refreshKey={selectedItem.statusTandaTangan}
              height="320px"
            />
            <p style={{ margin: '8px 0 0', fontSize: 12, color: '#4b5563', textAlign: 'center' }}>
              Tanda tangan di bawah akan diterapkan ke seluruh sertifikat peserta. Nama peserta otomatis dari akun masing-masing.
            </p>
          </div>

          <div className="ix-f2053a4">
            Penandatangan Sertifikat
          </div>
          <div className="mitra-penandatangan">
            <label>
              <span>Nama penandatangan <em aria-hidden="true">*</em></span>
              <input
                value={penandatangan.nama}
                maxLength={150}
                placeholder="mis. Ir. Budi Santoso, M.T."
                onChange={(e) => setPenandatangan((p) => ({ ...p, nama: e.target.value }))}
              />
            </label>
            <label>
              <span>Jabatan <em aria-hidden="true">*</em></span>
              <input
                value={penandatangan.jabatan}
                maxLength={150}
                placeholder="mis. Direktur Utama"
                onChange={(e) => setPenandatangan((p) => ({ ...p, jabatan: e.target.value }))}
              />
            </label>
            <small>Dicetak di bawah tanda tangan pada sertifikat (lengkap dengan gelar). Isian ini diingat untuk penandatanganan berikutnya.</small>
          </div>

          <div className="ix-f2053a4">
            Area Tanda Tangan &amp; Stempel Mitra
          </div>

          {/* Canvas area */}
          <div style={{ padding: 16, background: '#f9fafb', position: 'relative' }}>
            <div style={{ position: 'relative', borderRadius: 8, overflow: 'hidden', background: '#fff' }}>
              <SignatureCanvas ref={canvasRef} tool={tool} lineWidth={lineWidth} color={color} onKosongChange={k => setAdaTtd(!k)} />
              {stempelAktif && (
                <img
                  src={stempelAktif}
                  alt="Stempel mitra"
                  style={{ position: 'absolute', left: 24, bottom: 20, width: 84, opacity: 0.85, pointerEvents: 'none' }}
                />
              )}
            </div>
          </div>

          {/* Tools bar */}
          <div className="ix-73188d0">
            {/* Pen */}
            <button type="button" onClick={() => setTool('pen')}
              style={{ padding: '5px 10px', borderRadius: 6, border: '1px solid #d1d5db', background: tool === 'pen' ? '#111827' : '#fff', color: tool === 'pen' ? '#fff' : '#374151', display: 'flex', alignItems: 'center', gap: 5, fontSize: 13, cursor: 'pointer' }}>
              <PenTool size={14} /> Pen
            </button>
            {/* Eraser */}
            <button type="button" onClick={() => setTool('eraser')}
              style={{ padding: '5px 10px', borderRadius: 6, border: '1px solid #d1d5db', background: tool === 'eraser' ? '#111827' : '#fff', color: tool === 'eraser' ? '#fff' : '#374151', display: 'flex', alignItems: 'center', gap: 5, fontSize: 13, cursor: 'pointer' }}>
              <Eraser size={14} /> Eraser
            </button>
            {/* Upload Gambar TTD */}
            <label className="ix-e55b073">
              <Upload size={14} /> Upload Gambar
              <input type="file" accept="image/png,image/jpeg,image/webp,image/*" className="ix-3e2e7c3" onChange={async (e) => {
                const file = e.target.files[0];
                e.target.value = '';
                if (!file) return;
                try { await canvasRef.current?.loadImage(await siapkanGambarTandaTangan(file)); }
                catch (err) { toast(err.message, { tone: 'error' }); }
              }} />
            </label>
            {/* Size slider */}
            <div className="ix-3973df2">
              Size:
              <input type="range" min={1} max={10} value={lineWidth} onChange={(e) => setLineWidth(Number(e.target.value))}
                className="ix-38208a7" />
              {lineWidth}
            </div>
            {/* Color picker */}
            <div className="ix-3973df2">
              Color:
              <input type="color" value={color} onChange={(e) => setColor(e.target.value)}
                className="ix-4e5521b" />
            </div>
          </div>

          {/* Stempel instansi (diingat di perangkat ini) */}
          <div style={{ padding: '10px 16px 0' }}>
            <StempelPicker value={stampImg} onChange={setStampImg} label="Stempel" terkunci={!adaTtd} />
          </div>

          {/* Pratinjau & atur posisi TTD + stempel sebelum disimpan */}
          <div style={{ padding: '12px 16px 0' }}>
            <PosisiTtdEditor
              ambilTtd={() => canvasRef.current?.getDataURL()}
              stempel={stempelAktif}
              value={posisiTtd}
              onChange={setPosisiTtd}
              jabatan={penandatangan.jabatan.trim() || `Pimpinan ${currentMitra?.instansi || 'Mitra'}`}
              nama={penandatangan.nama.trim() || 'Nama penandatangan'}
            />
          </div>

          {/* Clear button */}
          <div className="ix-0643f82">
            <button type="button" onClick={() => canvasRef.current?.clear()}
              className="ix-87609d7">
              <X size={14} /> Clear
            </button>
          </div>

          {/* PIN & Simpan TTD */}
          <div className="ix-374de81">
            <label className="ix-e15491f">
              PIN Digital Signature <span className="ix-91f6676">*</span>
            </label>
            <div className="ix-7d7489e">
              <div className="ix-f68b1b2">
                <PasswordInput
                  value={signPin}
                  maxLength={6}
                  placeholder="Masukkan 6-digit PIN"
                  onChange={(e) => setSignPin(e.target.value)}
                  className="ix-a9d0f55"
                />
                {signPinError && <span className="ix-0f37ddb">{signPinError}</span>}
              </div>
              <button type="button" onClick={handleProsesTTE}
                className="ix-d50256f">
                <Check size={14} /> Simpan TTD
              </button>
            </div>
          </div>
        </div>

        {/* RIGHT: Informasi Sertifikat */}
        <div className="ix-814058e">
          <div className="ix-dccecf0">
            <h3 className="ix-46d82ea">Informasi Sertifikat</h3>
            <div className="ix-a022263">
              <div>
                <span className="ix-1a8e419">Nama Kegiatan</span>
                <div className="ix-b52bed0">{selectedItem.namaKegiatan}</div>
              </div>
              <div>
                <span className="ix-1a8e419">Template Sertifikat</span>
                <div className="ix-d057d00">{selectedItem.template || '-'}</div>
              </div>
              <div>
                <span className="ix-1a8e419">Penerima</span>
                <div className="ix-d057d00">{selectedItem.jumlahSertifikat} peserta hadir (nama otomatis dari akun)</div>
              </div>
              <div>
                <span className="ix-1a8e419">Penandatangan</span>
                <div className="ix-d057d00">{penandatangan.nama.trim() || '—'}{penandatangan.jabatan.trim() ? ` · ${penandatangan.jabatan.trim()}` : ''}</div>
              </div>
              <div>
                <span className="ix-1a8e419">Status Tanda Tangan</span>
                <div style={{ fontWeight: 600, color: isSignedMitra ? '#15803d' : '#B45309', marginTop: 2 }}>
                  {isSignedMitra ? 'Sudah Ditandatangani' : 'Belum Ditandatangani'}
                </div>
              </div>
            </div>
          </div>

          {/* Back button */}
          <button type="button" onClick={() => setViewMode('detail')}
            className="ix-2a643a2">
            <ArrowLeft size={14} /> Kembali ke Detail
          </button>
        </div>
      </div>
    </div>
  );
}
