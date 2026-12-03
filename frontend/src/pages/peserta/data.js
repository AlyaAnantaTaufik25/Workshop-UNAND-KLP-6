// Helper tampilan portal peserta

export function getWorkshopLocation(workshop, format = 'default') {
  if (workshop.mode === 'online') return 'Online';
  if (format === 'short') return workshop.shortPlace || workshop.place;
  if (format === 'full') return workshop.fullPlace || workshop.place;
  return workshop.place;
}

// Gambar cadangan untuk kegiatan tanpa poster (foto yang sama dengan seeder)
const FALLBACK_IMG = {
  data: 'https://images.unsplash.com/photo-1522202176988-66273c2fd55f?w=800&q=80',
  seminar: 'https://images.unsplash.com/photo-1540575467063-178a50c2df87?w=800&q=80',
  team: 'https://images.unsplash.com/photo-1552664730-d307ca884978?w=800&q=80',
  industri: 'https://images.unsplash.com/photo-1581092795360-fd1ca04f0952?w=800&q=80',
  tech: 'https://images.unsplash.com/photo-1531482615713-2afd69097998?w=800&q=80',
  riset: 'https://images.unsplash.com/photo-1523240795612-9a054b0db644?w=800&q=80',
  lead: 'https://images.unsplash.com/photo-1544531586-fde5298cdd40?w=800&q=80',
  write: 'https://images.unsplash.com/photo-1434030216411-0b793f4b4173?w=800&q=80',
};

const FALLBACK_RULES = [
  [/data|python|statisti|analisis/, 'data'],
  [/web|react|aplikasi|program|coding|ai\b|digital|teknologi|software/, 'tech'],
  [/public speaking|kepemimpinan|leader|pengembangan diri|komunikasi/, 'lead'],
  [/menulis|penulisan|artikel|jurnal|publikasi/, 'write'],
  [/riset|penelitian|inovasi/, 'riset'],
  [/industri|manufaktur|keberlanjutan/, 'industri'],
  [/desain|kreatif|proyek|tim|kolaborasi/, 'team'],
  [/keuangan|bisnis|wirausaha|pemasaran|marketing|webinar|seminar/, 'seminar'],
];

export const DEFAULT_WORKSHOP_IMAGE = FALLBACK_IMG.seminar;

/** Poster kegiatan, atau gambar cadangan sesuai judul/tema bila poster belum diunggah. */
export function getWorkshopImage(workshop) {
  if (workshop?.image) return workshop.image;
  const text = `${workshop?.title || ''} ${workshop?.theme || ''}`.toLowerCase();
  const hit = FALLBACK_RULES.find(([re]) => re.test(text));
  if (hit) return FALLBACK_IMG[hit[1]];
  const keys = Object.keys(FALLBACK_IMG);
  return FALLBACK_IMG[keys[Math.abs(Number(workshop?.id) || 0) % keys.length]];
}

/** onError <img>: ganti ke gambar default sekali saja bila URL poster rusak. */
export function handleWorkshopImageError(e) {
  if (e.currentTarget.dataset.fallback) return;
  e.currentTarget.dataset.fallback = '1';
  e.currentTarget.src = DEFAULT_WORKSHOP_IMAGE;
}

export function initials(name) {
  return name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();
}
