import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { LocateFixed, X } from 'lucide-react';
import './map-picker.css';

const UNAND = { lat: -0.9145, lng: 100.4602 }; // Kampus Limau Manis

const pinIcon = L.divIcon({
  className: 'mp-pin',
  html: '<span class="mp-pin-body"><span class="mp-pin-dot"></span></span>',
  iconSize: [30, 40],
  iconAnchor: [15, 38],
});

/**
 * Pemilih titik & radius geofence di peta sungguhan (Leaflet + OpenStreetMap).
 * Klik peta atau geser pin untuk memindahkan titik; slider/isian untuk radius;
 * koordinat juga bisa diketik manual.
 *
 * props: value { lat, lng, radius }, onApply(value), onClose()
 */
export default function MapPicker({ value, onApply, onClose, title = 'Titik pusat & radius geofence' }) {
  const start = {
    lat: Number(value?.lat) || UNAND.lat,
    lng: Number(value?.lng) || UNAND.lng,
    radius: Number(value?.radius) || 100,
  };
  const [pos, setPos] = useState(start);
  const [locError, setLocError] = useState('');
  const mapEl = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const circleRef = useRef(null);

  // Inisialisasi peta sekali
  useEffect(() => {
    const map = L.map(mapEl.current, { zoomControl: true, attributionControl: true }).setView([start.lat, start.lng], 17);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      // Server tile OSM menolak permintaan tanpa header Referer ("Access blocked")
      referrerPolicy: 'strict-origin-when-cross-origin',
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);
    const marker = L.marker([start.lat, start.lng], { draggable: true, icon: pinIcon, keyboard: true, title: 'Titik pusat gedung' }).addTo(map);
    const circle = L.circle([start.lat, start.lng], { radius: start.radius, color: '#15803d', weight: 2, fillColor: '#22c55e', fillOpacity: 0.18 }).addTo(map);
    const move = latlng => setPos(p => ({ ...p, lat: Number(latlng.lat.toFixed(6)), lng: Number(latlng.lng.toFixed(6)) }));
    marker.on('dragend', () => move(marker.getLatLng()));
    map.on('click', e => move(e.latlng));
    mapRef.current = map; markerRef.current = marker; circleRef.current = circle;
    // Ukuran peta dihitung ulang setelah modal tampil
    setTimeout(() => map.invalidateSize(), 60);
    return () => map.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sinkronkan pin & lingkaran dengan state
  useEffect(() => {
    if (!markerRef.current) return;
    const lat = Number(pos.lat);
    const lng = Number(pos.lng);
    if (pos.lat === '' || pos.lng === '' || !Number.isFinite(lat) || !Number.isFinite(lng)) return;
    markerRef.current.setLatLng([lat, lng]);
    circleRef.current.setLatLng([lat, lng]);
    circleRef.current.setRadius(pos.radius);
  }, [pos]);

  const lokasiSaya = () => {
    setLocError('');
    if (!window.isSecureContext) { setLocError('Lokasi perangkat hanya bisa dibaca lewat HTTPS atau localhost. Klik peta / geser pin, atau ketik koordinat.'); return; }
    if (!navigator.geolocation) { setLocError('Browser tidak mendukung lokasi.'); return; }
    navigator.geolocation.getCurrentPosition(
      p => {
        const next = { lat: Number(p.coords.latitude.toFixed(6)), lng: Number(p.coords.longitude.toFixed(6)) };
        setPos(cur => ({ ...cur, ...next }));
        mapRef.current?.setView([next.lat, next.lng], 18);
      },
      () => setLocError('Lokasi tidak dapat diambil. Izinkan akses lokasi browser.'),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const setCoord = (key, raw) => {
    raw = String(raw).replace(',', '.');
    const n = Number(raw);
    setPos(p => ({ ...p, [key]: raw.replace(/[^\d.-]/g, '') }));
    if (Number.isFinite(n) && raw !== '') {
      const next = { lat: Number(pos.lat), lng: Number(pos.lng), [key]: n };
      if (Number.isFinite(next.lat) && Number.isFinite(next.lng)) mapRef.current?.panTo([next.lat, next.lng]);
    }
  };
  const valid = pos.lat !== '' && pos.lng !== '' && Number.isFinite(Number(pos.lat)) && Number.isFinite(Number(pos.lng)) && Math.abs(Number(pos.lat)) <= 90 && Math.abs(Number(pos.lng)) <= 180;

  return (
    <div className="modal-overlay mp-overlay" onClick={onClose}>
      <div className="mp-box" role="dialog" aria-modal="true" aria-label={title} onClick={e => e.stopPropagation()}>
        <div className="mp-head">
          <strong>{title}</strong>
          <button type="button" className="mp-close" onClick={onClose} aria-label="Tutup"><X size={18} /></button>
        </div>
        <p className="mp-hint">Klik peta atau geser pin ke titik tengah gedung. Lingkaran hijau = area presensi yang diizinkan.</p>
        <div className="mp-map-wrap">
          <div ref={mapEl} className="mp-map" />
          <button type="button" className="mp-locate" onClick={lokasiSaya}><LocateFixed size={15} /> Lokasi saya</button>
        </div>
        {locError && <p className="mp-error" role="alert">{locError}</p>}
        <div className="mp-fields">
          <label><span>Latitude</span><input className="form-input" type="text" inputMode="decimal" value={pos.lat} onChange={e => setCoord('lat', e.target.value)} /></label>
          <label><span>Longitude</span><input className="form-input" type="text" inputMode="decimal" value={pos.lng} onChange={e => setCoord('lng', e.target.value)} /></label>
          <label className="mp-radius">
            <span>Radius geofence: <b>{pos.radius} m</b></span>
            <input type="range" min="20" max="500" step="5" value={pos.radius} onChange={e => setPos(p => ({ ...p, radius: Number(e.target.value) }))} />
          </label>
        </div>
        <div className="mp-actions">
          <button type="button" className="ui-btn" onClick={onClose}>Batal</button>
          <button type="button" className="ui-btn ui-btn--primary" disabled={!valid} onClick={() => onApply({ lat: String(pos.lat), lng: String(pos.lng), radius: pos.radius })}>Terapkan titik & radius</button>
        </div>
      </div>
    </div>
  );
}
