import { useOutletContext } from 'react-router-dom';
import { Award, CalendarCheck2, CheckCircle2, Hourglass } from 'lucide-react';
import ProfilePage from '../../components/ProfilePage';

/** Halaman profil peserta — data hanya-baca, ganti foto & kata sandi, serta rekap aktivitas. */
export default function ProfilPeserta() {
  const { registrations = [], certificates = [] } = useOutletContext() || {};
  const hitung = status => registrations.filter(r => r.status === status).length;
  const stats = [
    { label: 'Terdaftar', value: hitung('registered'), icon: CalendarCheck2, tone: '#0f5d46' },
    { label: 'Waiting list', value: hitung('waiting'), icon: Hourglass, tone: '#946515' },
    { label: 'Selesai', value: hitung('completed'), icon: CheckCircle2, tone: '#246580' },
    { label: 'Sertifikat', value: certificates.length, icon: Award, tone: '#8a4a12' },
  ];
  return <ProfilePage role="peserta" stats={stats} />;
}
