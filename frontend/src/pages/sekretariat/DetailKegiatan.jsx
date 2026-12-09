import { useEffect, useRef, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Check, CircleCheck, Send, Forward, Save, X, PenLine } from 'lucide-react';
import BackButton from '../../components/BackButton';
import SubmissionPdfPreview from '../../components/SubmissionPdfPreview';
import '../../components/feedback.css';
import NomorSertifikatFields from '../../components/NomorSertifikatFields';
import { contohNomor, galatNomor } from '../../utils/nomorSertifikat';
import { usePortalData } from '../../context/PortalData';
import { dialog, toast } from '../../components/Dialog';
import { certificatesApi } from '../../api';
import { sertStatusClass, sertStatusLabel } from './utils/sertifikatStatus';
import TtdWakilRektorModal from './TtdWakilRektorModal';

/* ─── Alur: (Mitra) → Sekretariat → Rektor → Sekretariat kirim ─── */
const URUTAN = ['menunggu-mitra', 'menunggu-sekretariat', 'menunggu-rektor', 'siap-dikirim', 'diterbitkan'];
function getSteps(sert) {
  // Ditolak = kembali ke tahap pemeriksaan Sekretariat (menunggu perbaikan Humas)
  const ditolak = sert.statusTandaTangan === 'ditolak-sekretariat';
  const pos = URUTAN.indexOf(ditolak ? 'menunggu-sekretariat' : sert.statusTandaTangan);
  const steps = [];
  if (!sert.perluMitra) {
    steps.push({
      label: 'Template diajukan Humas',
      done: !ditolak && pos >= 1,
      note: ditolak ? null : sert.waktuDiajukan ? `Diajukan ${sert.waktuDiajukan}` : null,
      pending: ditolak ? 'Menunggu perbaikan Humas' : null,
    });
  }
  if (sert.perluMitra) {
    steps.push({ label: 'Tanda tangan Pimpinan Mitra', done: pos > 0, note: sert.waktuTtdMitra ? `Ditandatangani ${sert.waktuTtdMitra}` : null });
  }
  steps.push({ label: 'Pemeriksaan & nomor oleh Sekretariat', done: pos > 1, note: sert.waktuDiteruskan ? `Diterima & diteruskan ${sert.waktuDiteruskan}` : null });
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
  const [wakilOpen, setWakilOpen] = useState(false);
  const nomorCardRef = useRef(null);
  const { id } = useParams();
  const navigate = useNavigate();

  const sert = sertifikatData.find(s => String(s.id) === id);

  // Daftar template: template UNAND + template yang sedang dipakai pengajuan (mis. template mitra)
  const templateOptions = sert && sert.templateId && !humasTemplates.some(t => t.id === sert.templateId)
    ? [{ id: sert.templateId, nama: sert.template, desainKey: sert.desainKey }, ...humasTemplates]
    : humasTemplates;
  const [selectedTemplate] = useState(() => {
    if (!sert) return templateOptions[0];
    return templateOptions.find(t => t.id === sert.templateId) || { id: '', nama: 'Belum dipilih', desainKey: sert.desainKey || 'klasik' };
  });
  const [nomor, setNomor] = useState(() => (sert ? nomorDari(sert) : nomorDari({})));

  // Sinkronkan isian bila data pengajuan berubah dari server (SSE/reload)
  const sertKey = sert ? `${sert.id}|${sert.nomorMode}|${sert.nomorFormat}|${sert.nomorAwal}` : '';
  useEffect(() => {
    if (!sert) return;
    setNomor(nomorDari(sert));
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
  const nomorBerubah = !samaNomor(nomor, nomorDari(sert));
  const nomorTerisi = Boolean(String(nomor.nomorFormat || '').trim());
  const steps = getSteps(sert);

  const validNomor = () => {
    if (!String(nomor.nomorFormat || '').trim()) {
      toast(
        nomor.nomorMode === 'sama'
          ? 'Isi nomor sertifikat yang dipakai bersama semua peserta.'
          : 'Isi format nomor sertifikat terlebih dahulu sebelum melanjutkan ke Rektor.',
        { tone: 'error' },
      );
      return false;
    }
    if (galatNomor(nomor)) { toast(galatNomor(nomor), { tone: 'error' }); return false; }
    return true;
  };

  const simpanNomor = () => validNomor() && jalan(
    () => certificatesApi.verifySubmission(sert.id, { ...nomor }),
    'Nomor sertifikat disimpan.',
  );

  const teruskan = async () => {
    if (!String(nomor.nomorFormat || '').trim()) {
      await dialog.alert({
        title: 'Nomor Sertifikat Belum Diisi',
        message: 'Harap isi nomor sertifikat terlebih dahulu pada panel "Nomor Sertifikat" sebelum pengajuan dapat diteruskan ke Rektor.',
        tone: 'warning',
        confirmText: 'Isi Nomor Sekarang',
      });
      nomorCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      nomorCardRef.current?.querySelector('input.form-input')?.focus({ preventScroll: true });
      return;
    }
    if (galatNomor(nomor)) {
      await dialog.alert({ title: 'Format Nomor Belum Benar', message: galatNomor(nomor), tone: 'warning', confirmText: 'Perbaiki Nomor' });
      nomorCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      nomorCardRef.current?.querySelector('input.form-input')?.focus({ preventScroll: true });
      return;
    }
    const ok = await dialog.confirm({
      title: sert.perluMitra ? 'Teruskan ke Rektor?' : 'Terima & teruskan ke Rektor?',
      message: `Pengajuan "${sert.namaKegiatan}" akan diteruskan ke Rektor untuk ditandatangani. Contoh nomor: ${contohNomor(nomor, 1, sert.jumlahSertifikat)}.`,
      confirmText: sert.perluMitra ? 'Teruskan ke Rektor' : 'Terima & Teruskan',
    });
    if (!ok) return;
    await jalan(() => certificatesApi.forwardSubmission(sert.id, { ...nomor }), 'Pengajuan diteruskan ke Rektor.');
  };

  // Kegiatan UNAND saja: template dari Humas bisa ditolak dengan catatan (kembali ke Humas untuk diperbaiki)
  const bisaTolak = status === 'menunggu-sekretariat' && !sert.perluMitra;
  const tolak = async () => {
    const catatan = await dialog.prompt({
      title: 'Tolak pengajuan template?',
      message: `Pengajuan "${sert.namaKegiatan}" dikembalikan ke Humas. Tuliskan apa yang perlu diperbaiki.`,
      label: 'Catatan penolakan', placeholder: 'Contoh: Nama & gelar Rektor salah, posisi tanda tangan menutupi logo.',
      required: true, confirmText: 'Tolak Pengajuan', tone: 'danger',
    });
    if (catatan === null || catatan === undefined) return;
    if (String(catatan).trim().length < 5) {
      toast('Catatan penolakan minimal 5 karakter.', { tone: 'error' });
      return;
    }
    await jalan(() => certificatesApi.rejectSubmission(sert.id, String(catatan).trim()), 'Pengajuan ditolak dan dikembalikan ke Humas.');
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
        {/* KIRI: pratinjau sertifikat, lalu alur tanda tangan & tindakan di bawahnya */}
        <div className="sk-left-col">
        <div className="detail-preview-panel">
          <div className="detail-preview-header">
            <span className="detail-preview-label">Pratinjau Sertifikat</span>
          </div>
          <div style={{ padding: '4px' }}>
            {/* PDF dari server: template, tata letak, nomor, TTD & stempel = sertifikat yang nanti terbit */}
            <SubmissionPdfPreview submissionId={sert.id} templateId={selectedTemplate?.id} nomor={nomor} />
          </div>
        </div>
          <div className="sk-flow-row">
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
                      {step.done ? (step.note || 'Selesai') : step.pending || (step.current ? 'Sedang berjalan' : 'Menunggu')}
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
                  <button
                    type="button"
                    className="btn-terbitkan"
                    disabled={saving}
                    onClick={teruskan}
                  >
                    <Forward size={15} /> {bisaTolak ? 'Terima & Teruskan ke Rektor' : 'Teruskan ke Rektor'}
                  </button>
                  {bisaTolak && (
                    <button type="button" className="ui-btn ui-btn--secondary" style={{ width: '100%', color: '#b91c1c' }} disabled={saving} onClick={tolak}>
                      <X size={15} /> Tolak dengan Catatan
                    </button>
                  )}
                  <p className="btn-terbitkan-note">
                    {!nomorTerisi
                      ? 'Wajib mengisi nomor sertifikat di panel "Nomor Sertifikat" terlebih dahulu sebelum dapat diteruskan ke Rektor.'
                      : bisaTolak
                        ? 'Periksa template & nomor sertifikat dari Humas. Terima untuk diteruskan ke Rektor, atau tolak dengan catatan agar Humas memperbaiki.'
                        : 'Periksa template & nomor sertifikat, lalu teruskan ke Rektor untuk ditandatangani.'}
                  </p>
                </>
              )}
              {status === 'ditolak-sekretariat' && (
                <div className="sk-tolak-box">
                  <p className="sk-tolak-title">Ditolak{sert.waktuDitolak ? ` · ${sert.waktuDitolak}` : ''}</p>
                  {sert.catatanTolak && <p className="sk-tolak-text">{sert.catatanTolak}</p>}
                  <p className="btn-terbitkan-note">Menunggu Humas memperbaiki template lalu mengajukan ulang.</p>
                </div>
              )}
              {status === 'menunggu-rektor' && (
                <>
                  <p className="btn-terbitkan-note">Menunggu tanda tangan Rektor{sert.waktuDiteruskan ? ` (diteruskan ${sert.waktuDiteruskan})` : ''}.</p>
                  <button type="button" className="ui-btn ui-btn--secondary" style={{ width: '100%' }} disabled={saving} onClick={() => setWakilOpen(true)}>
                    <PenLine size={15} /> Tanda tangani a.n. Rektor
                  </button>
                  <p className="btn-terbitkan-note">Bila Rektor berhalangan dan memberi mandat, Sekretariat dapat mengunggah tanda tangan (+ stempel) Rektor. Tercatat di riwayat & Rektor diberi tahu.</p>
                  {wakilOpen && <TtdWakilRektorModal sert={sert} onClose={() => setWakilOpen(false)} onDone={reload} />}
                </>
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
                <div className="sk-terkirim-box" role="status">
                  <span className="sk-terkirim-ikon" aria-hidden="true"><CircleCheck size={22} /></span>
                  <div>
                    <p className="sk-terkirim-title">Sertifikat sudah dikirim</p>
                    <p className="sk-terkirim-text">
                      {sert.jumlahSertifikat ? <><b>{sert.jumlahSertifikat} peserta</b> telah menerima sertifikat.</> : 'Seluruh peserta yang memenuhi syarat telah menerima sertifikat.'}
                    </p>
                    {sert.waktuDikirim && <p className="sk-terkirim-waktu">{sert.waktuDikirim}</p>}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="detail-right-panel">
          <div className="info-card">
            <p className="info-card-title">Informasi Dokumen</p>

            <div className="info-row" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: '6px' }}>
              <span className="info-row-label">Template Sertifikat</span>
              <span className="info-row-value">{selectedTemplate?.nama || 'Belum dipilih'}</span>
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
            {sert.ttdRektorDiwakilkan && (
              <div className="info-row" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
                <span className="info-row-label">Diwakilkan</span>
                <span className="info-row-value" style={{ textAlign: 'left', fontWeight: 500 }}>
                  Dibubuhkan a.n. Rektor oleh {sert.pewakilRektor || 'Sekretariat'}{sert.mandatRektor ? ` · Mandat: ${sert.mandatRektor}` : ''}
                </span>
              </div>
            )}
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
          <div className="info-card sk-nomor-card" ref={nomorCardRef}>
            <p className="info-card-title">Nomor Sertifikat</p>
            <NomorSertifikatFields bare required={bolehEditNomor} value={nomor} onChange={setNomor} disabled={saving || !bolehEditNomor} jumlahPeserta={sert.jumlahSertifikat} />
            {bolehEditNomor && nomorBerubah && (
              <button type="button" className="ui-btn ui-btn--secondary" disabled={saving} onClick={simpanNomor}>
                <Save size={15} /> Simpan Nomor
              </button>
            )}
            {!bolehEditNomor && <p className="sk-nomor-lock">Nomor terkunci setelah pengajuan diteruskan ke Rektor.</p>}
          </div>

        </div>
      </div>
    </div>
  );
}
