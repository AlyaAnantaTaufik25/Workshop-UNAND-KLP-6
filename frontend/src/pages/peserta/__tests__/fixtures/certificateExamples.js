const events = [
  ['mitra-004', 'Manajemen Proyek Kolaboratif', 'PT Semen Padang', 'mitra', 'DEMO/Mitra/4/2026'],
  ['unand-1004', 'Workshop Penulisan Artikel Ilmiah UNAND', 'UNAND', 'unand', 'UNAND/SERT/1004/2026'],
  ['mitra-005', 'Workshop Desain Grafis', 'PT Semen Padang', 'mitra', 'DEMO/Mitra/5/2026'],
  ['unand-1005', 'Workshop Metodologi Penelitian', 'UNAND', 'unand', 'UNAND/SERT/1005/2026'],
  ['mitra-006', 'Seminar Teknologi Informasi', 'PT Semen Padang', 'mitra', 'DEMO/Mitra/6/2026'],
];

export const certificateWorkshops = events.map(([id, title, issuer]) => ({
  id: `sertifikat-${id}`, title, completed: true, mode: 'offline', theme: 'Pengembangan Diri',
  date: '15 April 2026', isoDate: '2026-04-15', time: '09.00 - 12.00 WIB',
  place: 'Convention Hall UNAND', shortPlace: 'Convention Hall UNAND',
  description: `Kegiatan pengembangan kompetensi bersama ${issuer}.`,
  about: 'Kegiatan telah selesai. Sertifikat peserta diterbitkan setelah kehadiran divalidasi.',
  target: 'Mahasiswa dan peserta umum.', speaker: 'Tim Pemateri', speakerRole: 'Pemateri kegiatan', partner: issuer,
}));

export const certificateRegistrations = certificateWorkshops.map(workshop => ({
  workshopId: workshop.id, status: 'completed',
  attendance: { status: 'present', method: 'qr-location', submittedAt: '2026-04-15T09:05:00+07:00' },
}));

export const certificateRecords = events.map(([id, , issuer, issuerType, number]) => ({
  id, workshopId: `sertifikat-${id}`, number, issuer, issuerType,
  issued: '18 April 2026', recipient: id === 'unand-1005' ? 'Nadia Amela' : 'Nadia Amelia',
  degree: '', additionalInfo: '', kind: id === 'mitra-006' ? 'Seminar' : 'Workshop',
}));
