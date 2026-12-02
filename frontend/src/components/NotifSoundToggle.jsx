import { useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { isSoundEnabled, setSoundEnabled, playNotificationSound } from '../api/realtime';

/** Tombol nyala/mati bunyi notifikasi (disimpan per perangkat) */
export default function NotifSoundToggle() {
  const [on, setOn] = useState(isSoundEnabled);
  const toggle = () => {
    const next = !on;
    setSoundEnabled(next);
    setOn(next);
    if (next) playNotificationSound();
  };
  return (
    <button type="button" className="notif-sound-toggle" onClick={toggle}
      aria-pressed={on} title={on ? 'Matikan bunyi notifikasi' : 'Nyalakan bunyi notifikasi'}>
      {on ? <Volume2 size={13} /> : <VolumeX size={13} />} {on ? 'Bunyi aktif' : 'Bunyi mati'}
    </button>
  );
}
