import { useState } from 'react';
import { Copy, ExternalLink, Video } from 'lucide-react';
import { workshopsApi } from '../api';
import { toast } from './Dialog';
import './meeting-link.css';

/**
 * Link pertemuan kegiatan online (Zoom / Google Meet) yang bisa diisi atau diubah
 * oleh Humas maupun Mitra penyelenggara. Link dibagikan ke peserta terdaftar.
 */
export default function MeetingLinkCard({ workshop, onSaved }) {
  const [value, setValue] = useState(workshop.meetingUrl || '');
  const [editing, setEditing] = useState(!workshop.meetingUrl);
  const [saving, setSaving] = useState(false);
  if (workshop.mode !== 'online') return null;
  const terkunci = workshop.status === 'selesai';

  const save = async e => {
    e.preventDefault();
    const url = value.trim();
    if (url && !/^https?:\/\//i.test(url)) { toast('Link harus diawali https://', { tone: 'error' }); return; }
    setSaving(true);
    try {
      await workshopsApi.meetingLink(workshop.id, url);
      toast(url ? 'Link pertemuan tersimpan.' : 'Link pertemuan dihapus.');
      setEditing(!url);
      await onSaved?.();
    } catch (err) {
      toast(err.message, { tone: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const copy = async () => {
    try { await navigator.clipboard.writeText(workshop.meetingUrl); toast('Link disalin.'); } catch { toast('Salin manual dari kolom link.', { tone: 'error' }); }
  };

  return (
    <section className="ml-card" aria-label="Link pertemuan online">
      <div className="ml-head"><Video size={17} aria-hidden="true" /><strong>Link pertemuan (online)</strong></div>
      {terkunci ? (
        workshop.meetingUrl ? <a className="ml-link" href={workshop.meetingUrl} target="_blank" rel="noreferrer">{workshop.meetingUrl}</a>
          : <p className="ml-hint">Kegiatan sudah selesai — link tidak dapat diubah.</p>
      ) : !editing && workshop.meetingUrl ? (
        <>
          <a className="ml-link" href={workshop.meetingUrl} target="_blank" rel="noreferrer">{workshop.meetingUrl}</a>
          <div className="ml-actions">
            <a className="ui-btn" href={workshop.meetingUrl} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Buka</a>
            <button type="button" className="ui-btn" onClick={copy}><Copy size={14} /> Salin</button>
            <button type="button" className="ui-btn" onClick={() => { setValue(workshop.meetingUrl); setEditing(true); }}>Ubah</button>
          </div>
        </>
      ) : (
        <form className="ml-form" onSubmit={save}>
          <input className="form-input" type="url" inputMode="url" placeholder="https://zoom.us/j/123 4567 8910" value={value} onChange={e => setValue(e.target.value)} aria-label="Link pertemuan" />
          <div className="ml-actions">
            <button type="submit" className="ui-btn ui-btn--primary" disabled={saving}>{saving ? 'Menyimpan…' : 'Simpan link'}</button>
            {workshop.meetingUrl && <button type="button" className="ui-btn" onClick={() => setEditing(false)}>Batal</button>}
          </div>
          <p className="ml-hint">Link dibagikan ke peserta terdaftar menjelang kegiatan dimulai.</p>
        </form>
      )}
    </section>
  );
}
