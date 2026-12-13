import { MapPinOff, TriangleAlert } from 'lucide-react';

/**
 * Peringatan anti fake GPS untuk panitia:
 *  - percobaan presensi yang DITOLAK server karena lokasi palsu (mock location, perpindahan mustahil, dll.)
 *  - tanda LUNAK pada presensi yang diterima (mis. koordinat identik dengan peserta lain)
 */
export default function PeringatanLokasi({ curiga, percobaan = 0, terakhir = null }) {
  if (!curiga && !percobaan) return null;
  return (
    <div style={{ display: 'grid', gap: 4, marginTop: 4 }}>
      {percobaan > 0 && (
        <span title={terakhir ? `Terakhir: ${terakhir}` : undefined}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, fontWeight: 700, color: '#b91c1c' }}>
          <MapPinOff size={13} aria-hidden="true" />{percobaan}× percobaan lokasi palsu ditolak
        </span>
      )}
      {curiga && (
        <span style={{ display: 'inline-flex', alignItems: 'flex-start', gap: 4, fontSize: 12, color: '#946515' }}>
          <TriangleAlert size={13} aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }} />Lokasi perlu dicek: {curiga}
        </span>
      )}
    </div>
  );
}
