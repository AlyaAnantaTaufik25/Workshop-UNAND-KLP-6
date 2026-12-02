import { useState } from 'react';
import { feedbackApi } from '../../api';
import { Modal } from './components';
import StarRating from '../../components/StarRating';
import '../../components/feedback.css';

/** Dialog ulasan kegiatan (opsional — tidak memengaruhi unduhan sertifikat) */
export default function ReviewDialog({ workshop, review, onClose, onSaved, notify }) {
  const [rating, setRating] = useState(review?.rating || 0);
  const [ratingPemateri, setRatingPemateri] = useState(review?.ratingPemateri || null);
  const [komentar, setKomentar] = useState(review?.komentar || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async () => {
    if (!rating) return setError('Pilih penilaian bintang untuk kegiatan ini.');
    setBusy(true);
    setError('');
    try {
      const saved = await feedbackApi.saveReview(workshop.id, { rating, ratingPemateri, komentar });
      onSaved(saved);
      notify?.('Terima kasih! Ulasan Anda membantu panitia meningkatkan kegiatan berikutnya.');
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title={review ? 'Ubah ulasan' : 'Beri ulasan kegiatan'} onClose={onClose}>
      <div className="peserta-modal-body" style={{ display: 'grid', gap: 16 }}>
        <div>
          <h3 style={{ margin: 0 }}>{workshop.title}</h3>
          <p style={{ margin: '4px 0 0' }}>Ulasan bersifat opsional dan tidak memengaruhi sertifikat Anda.</p>
        </div>
        <StarRating label="Penilaian kegiatan" value={rating} onChange={v => { setRating(v || 0); setError(''); }} />
        {workshop.speaker && <StarRating label={`Penilaian pemateri (${workshop.speaker})`} value={ratingPemateri} onChange={setRatingPemateri} optional size={24} />}
        <label className="fb-field">Kesan & saran
          <textarea value={komentar} maxLength={1000} onChange={e => setKomentar(e.target.value)} placeholder="Apa yang paling bermanfaat? Apa yang perlu ditingkatkan?" />
          <small>{komentar.length}/1000 · opsional</small>
        </label>
        {error && <p className="fb-alert" role="alert">{error}</p>}
      </div>
      <footer>
        <button className="peserta-button peserta-button--secondary" onClick={onClose} disabled={busy}>Nanti saja</button>
        <button className="peserta-button" onClick={submit} disabled={busy}>{busy ? 'Menyimpan…' : review ? 'Simpan Perubahan' : 'Kirim Ulasan'}</button>
      </footer>
    </Modal>
  );
}
