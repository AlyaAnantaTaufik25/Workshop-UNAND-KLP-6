import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Check, Send, Forward, Save } from 'lucide-react';
import BackButton from '../../components/BackButton';
import CertificateTemplateRenderer from '../../components/CertificateTemplateRenderer';
import NomorSertifikatFields from '../../components/NomorSertifikatFields';
import { contohNomor } from '../../utils/nomorSertifikat';
import { usePortalData } from '../../context/PortalData';
import { dialog, toast } from '../../components/Dialog';
import { certificatesApi } from '../../api';
import Select from '../../components/Select';
import { sertStatusClass, sertStatusLabel } from './utils/sertifikatStatus';

/* ─── Alur: (Mitra) → Sekretariat → Rektor → Sekretariat kirim ─── */
const URUTAN = ['menunggu-mitra', 'menunggu-sekretariat', 'menunggu-rektor', 'siap-dikirim', 'diterbitkan'];
function getSteps(sert) {
  const pos = URUTAN.indexOf(sert.statusTandaTangan);
  const steps = [];
  if (sert.perluMitra) {
    steps.push({ label: 'Tanda tangan Pimpinan Mitra', done: pos > 0, note: sert.waktuTtdMitra ? `Ditandatangani ${sert.waktuTtdMitra}` : null });
  }
  steps.push({ label: 'Pemeriksaan & nomor oleh Sekretariat', done: pos > 1, note: sert.waktuDiteruskan ? `Diteruskan ${sert.waktuDiteruskan}` : null });
  steps.push({ label: 'Tanda tangan Rektor', done: pos > 2, note: sert.waktuTtdRektor ? `Ditandatangani ${sert.waktuTtdRektor}` : null });
  steps.push({ label: 'Dikirim ke peserta oleh Sekretariat', done: pos > 3, note: sert.waktuDikirim ? `Dikirim ${sert.waktuDikirim}` : null });
  const firstOpen = steps.findIndex(s => !s.done);
  return steps.map((s, i) => ({ ...s, current: i === firstOpen }));
}

const nomorDari = s => ({ nomorMode: s.nomorMode || 'urut', nomorFormat: s.nomorFormat || '', nomorAwal: s.nomorAwal || 1 });
const samaNomor = (a, b) => a.nomorMode === b.nomorMode && String(a.nomorFormat).trim() === String(b.nomorFormat).trim() && Number(a.nomorAwal) === Number(b.nomorAwal);

export default function DetailKegiatan() {
  const { sertifikatData, humasTemplates, reload } = usePortalData();
  const [saving, setSaving] = useState(false);
  const { id } = useParams();
  const navigate = useNavigate();

  const sert = sertifikatData.find(s => String(s.id) === id);

  // Daftar template: template UNAND + template yang sedang dipakai pengajuan (mis. template mitra)
  const templateOptions = sert && sert.templateId && !humasTemplates.some(t => t.id === sert.templateId)
    ? [{ id: sert.templateId, nama: sert.template, desainKey: sert.desainKey }, ...humasTemplates]
    : humasTemplates;
  const [selectedTemplate, setSelectedTemplate] = useState(() => {
    if (!sert) return templateOptions[0];
    return templateOptions.find(t => t.id === sert.templateId) || { id: '', nama: 'Belum dipilih', desainKey: sert.desainKey || 'klasik' };
  });
  const [nomor, setNomor] = useState(() => (sert ? nomorDari(sert) : nomorDari({})));
  const [nomorSk, setNomorSk] = useState(() => (sert && sert.nomorSK !== '-' ? sert.nomorSK : ''));

  // Sinkronkan isian bila data pengajuan berubah dari server (SSE/reload)
  const sertKey = sert ? `${sert.id}|${sert.nomorMode}|${sert.nomorFormat}|${sert.nomorAwal}|${sert.nomorSK}` : '';
  useEffect(() => {
    if (!sert) return;
    setNomor(nomorDari(sert));
    setNomorSk(sert.nomorSK !== '-' ? sert.nomorSK : '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sertKey]);

  const jalan = async (fn, pesan) => {
    setSaving(true);
    try {
      await fn();
      await reload();
      if (pesan) toast(pesan);
      return true;
    } catch (err) {
      toast(err.message, { tone: 'error' });
      return false;
    } finally {
      setSaving(false);
    }
  };

  if (!sert) {
    return (
      <div style={{ padding: '40px', textAlign: 'center', color: 'var(--gray-500, #6b7280)' }}>
        <p>Data tidak ditemukan.</p>
        <BackButton onClick={() => navigate('/sekretariat/sertifikat')} label="Kembali ke Sertifikat" />
      </div>
    );
  }

  const status = sert.statusTandaTangan;
  const bolehEditNomor = status === 'menunggu-mitra' || status === 'menunggu-sekretariat';
  const nomorBerubah = !samaNomor(nomor, nomorDari(sert)) || (nomorSk || '') !== (sert.nomorSK !== '-' ? sert.nomorSK : '');
  const steps = getSteps(sert);

  const validNomor = () => {
    if (nomor.nomorMode === 'sama' && !String(nomor.nomorFormat).trim()) {
      toast('Isi nomor sertifikat yang dipakai bersama semua peserta.', { tone: 'error' });
      return false;
    }
    return true;
  };

  const simpanNomor = () => validNomor() && jalan(
    () => certificatesApi.verifySubmission(sert.id, { ...nomor, nomorSk }),
    'Nomor sertifikat disimpan.',
  );

  const teruskan = async () => {
    if (!validNomor()) return;
    const ok = await dialog.confirm({
      title: 'Teruskan ke Rektor?',
      message: `Pengajuan "${sert.namaKegiatan}" akan diteruskan ke Rektor untuk ditandatangani. Contoh nomor: ${contohNomor(nomor, 1, sert.jumlahSertifikat)}.`,
      confirmText: 'Teruskan ke Rektor',
    });
    if (!ok) return;
    await jalan(() => certificatesApi.forwardSubmission(sert.id, { ...nomor, nomorSk }), 'Pengajuan diteruskan ke Rektor.');
  };

  const kirim = async () => {
    const ok = await dialog.confirm({
      title: 'Kirim sertifikat ke peserta?',
      message: `Sertifikat akan diterbitkan dan dikirim ke ${sert.jumlahSertifikat} peserta yang hadir. Tindakan ini tidak dapat dibatalkan.`,
      confirmText: 'Kirim ke Peserta',
    });
    if (!ok) return;
    await jalan(() => certificatesApi.sendSubmission(sert.id), 'Sertifikat dikirim ke seluruh peserta.');
  };

  const catatanVerifikasi = async () => {
    const catatan = await dialog.prompt({
      title: 'Catatan pemeriksaan',
      message: 'Tambahkan catatan untuk Humas/Rektor bila perlu.',
      label: 'Catatan', placeholder: 'Contoh: Nama kegiatan & nomor SK sudah sesuai.',
      required: false, confirmText: 'Simpan Catatan', defaultValue: sert.catatan || '',
    });
    if (catatan === null) return;
    await jalan(() => certificatesApi.verifySubmission(sert.id, { catatan }), 'Catatan disimpan.');
  };

  return (
    <div>
      <BackButton to="/sekretariat/sertifikat" label="Kembali ke Daftar Sertifikat" />

      <div className="detail-header">
        <p className="detail-source-tag">Sumber {sert.sumber}</p>
        <div className="detail-title">
          {sert.namaKegiatan}
          <span className={sertStatusClass[status] || 'badge badge-gray'}>
            {sertStatusLabel[status] || sert.statusLabel}
          </span>
        </div>
        <p className="detail-subtitle">
          {sert.jenis} · {sert.penyelenggara} · {sert.tanggalPengajuan}
        </p>
      </div>

      <div className="detail-layout">
        {/* KIRI: pratinjau sertifikat dengan TTD & stempel yang sudah masuk */}
        <div className="detail-preview-panel">
          <div className="detail-preview-header">
            <span className="detail-preview-label">Pratinjau Sertifikat</span>
          </div>
          <div style={{ padding: '4px' }}>
            <CertificateTemplateRenderer
              desainKey={selectedTemplate?.desainKey || 'klasik'}
              namaKegiatan={sert.namaKegiatan}
              namaPeserta={sert.penerimaContoh && sert.penerimaContoh !== '-' ? sert.penerimaContoh : 'Nama Peserta'}
              tanggal={sert.tanggalKegiatan || sert.tanggalPengajuan}
              penyelenggara={sert.penyelenggara}
              nomorSertifikat={contohNomor(nomor, 1, sert.jumlahSertifikat)}
              ttdMitra={sert.mitraSignature}
              stempelMitra={sert.mitraStamp}
              ttdRektor={sert.rektorSignature}
              stempelRektor={sert.rektorStamp}
            />
          </div>
        </div>

        <div className="detail-right-panel">
          <div className="info-card">
            <p className="info-card-title">Informasi Dokumen</p>

            <div className="info-row" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: '6px' }}>
              <span className="info-row-label">Template Sertifikat</span>
              <Select
                className="filter-select"
                style={{ width: '100%', height: '38px', fontSize: '13px', background: '#ffffff', borderColor: 'var(--gray-300)', color: 'var(--gray-900)' }}
                value={selectedTemplate?.id ?? ''}
                disabled={saving || !bolehEditNomor}
                onChange={async (e) => {
                  const chosen = templateOptions.find(t => t.id === Number(e.target.value));
                  if (!chosen || chosen.id === selectedTemplate?.id) return;
                  const prev = selectedTemplate;
                  setSelectedTemplate(chosen);
                  const ok = await jalan(() => certificatesApi.verifySubmission(sert.id, { templateId: chosen.id }), `Template "${chosen.nama}" diterapkan.`);
                  if (!ok) setSelectedTemplate(prev);
                }}
              >
                {!selectedTemplate?.id && <option value="">Belum dipilih</option>}
                {templateOptions.map(t => <option key={t.id} value={t.id}>{t.nama}</option>)}
              </Select>
            </div>

            <div className="info-row">
              <span className="info-row-label">Penerima</span>
              <span className="info-row-value" style={{ color: 'var(--green-700)', fontWeight: 600 }}>{sert.jumlahSertifikat} peserta hadir</span>
            </div>
            <div className="info-row">
              <span className="info-row-label">Penyelenggara</span>
              <span className="info-row-value">{sert.penyelenggara}</span>
            </div>
            {sert.perluMitra && (
              <div className="info-row">
                <span className="info-row-label">TTD Mitra</span>
                <span className="info-row-value">{sert.waktuTtdMitra ? `${sert.penandatanganMitra || 'Pimpinan Mitra'} · ${sert.waktuTtdMitra}` : 'Belum'}</span>
              </div>
            )}
            <div className="info-row">
              <span className="info-row-label">TTD Rektor</span>
              <span className="info-row-value">{sert.waktuTtdRektor ? `${sert.penandatanganRektor || 'Rektor'} · ${sert.waktuTtdRektor}` : 'Belum'}</span>
            </div>
            {sert.catatan && (
              <div className="info-row" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
                <span className="info-row-label">Catatan</span>
                <span className="info-row-value" style={{ textAlign: 'left', fontWeight: 500 }}>{sert.catatan}</span>
              </div>
            )}
            {status !== 'diterbitkan' && (
              <button type="button" className="ui-btn ui-btn--secondary" style={{ width: '100%', marginTop: 12 }} disabled={saving} onClick={catatanVerifikasi}>
                {sert.catatan ? 'Ubah Catatan' : 'Tambah Catatan'}
              </button>
            )}
          </div>

          {/* Nomor sertifikat: diisi Sekretariat sebelum diteruskan ke Rektor */}
          <div className="info-card sk-nomor-card">
            <p className="info-card-title">Nomor Sertifikat</p>
            <NomorSertifikatFields value={nomor} onChange={setNomor} disabled={saving || !bolehEditNomor} jumlahPeserta={sert.jumlahSertifikat} />
            <label className="sk-nomor-sk">
              <span>Nomor SK (opsional)</span>
              <input className="form-input" value={nomorSk} maxLength={100} disabled={saving || !bolehEditNomor}
                onChange={e => setNomorSk(e.target.value)} placeholder="Contoh: 1234/UN16.R/KPT/2026" />
            </label>
            {bolehEditNomor && nomorBerubah && (
              <button type="button" className="ui-btn ui-btn--secondary" disabled={saving} onClick={simpanNomor}>
                <Save size={15} /> Simpan Nomor
              </button>
            )}
            {!bolehEditNomor && <p className="sk-nomor-lock">Nomor terkunci setelah pengajuan diteruskan ke Rektor.</p>}
          </div>

          <div className="process-card">
            <p className="process-card-title">Alur tanda tangan · Sumber {sert.sumber}</p>
            {steps.map((step, i) => (
              <div className="process-step" key={i}>
                <div className={`process-step-num ${step.done ? 'step-done' : 'step-waiting'}`}>
                  {step.done ? <Check size={12} /> : i + 1}
                </div>
                <div className="process-step-info">
                  <p className="process-step-label">{step.label}</p>
                  <p className={`process-step-status${step.done ? ' done' : ''}`}>
                    {step.done ? (step.note || 'Selesai') : step.current ? 'Sedang berjalan' : 'Menunggu'}
                  </p>
                </div>
              </div>
            ))}
          </div>

          <div className="action-buttons">
            {status === 'menunggu-mitra' && (
              <p className="btn-terbitkan-note">Menunggu Pimpinan Mitra menandatangani. Anda tetap dapat menyiapkan nomor sertifikat.</p>
            )}
            {status === 'menunggu-sekretariat' && (
              <>
                <button type="button" className="btn-terbitkan" disabled={saving} onClick={teruskan}>
                  <Forward size={15} /> Teruskan ke Rektor
                </button>
                <p className="btn-terbitkan-note">Periksa template & nomor sertifikat, lalu teruskan ke Rektor untuk ditandatangani.</p>
              </>
            )}
            {status === 'menunggu-rektor' && (
              <p className="btn-terbitkan-note">Menunggu tanda tangan Rektor{sert.waktuDiteruskan ? ` (diteruskan ${sert.waktuDiteruskan})` : ''}.</p>
            )}
            {status === 'siap-dikirim' && (
              <>
                <button type="button" className="btn-terbitkan" disabled={saving} onClick={kirim}>
                  <Send size={15} /> Kirim ke Peserta
                </button>
                <p className="btn-terbitkan-note">Rektor sudah menandatangani. Klik kirim untuk menerbitkan sertifikat ke seluruh peserta.</p>
              </>
            )}
            {status === 'diterbitkan' && (
              <p className="btn-terbitkan-note">Sertifikat sudah dikirim ke peserta{sert.waktuDikirim ? ` pada ${sert.waktuDikirim}` : ''}.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
