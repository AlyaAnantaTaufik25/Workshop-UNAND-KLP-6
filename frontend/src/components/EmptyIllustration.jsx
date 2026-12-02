/** Ilustrasi keadaan kosong bertema UNAND (dokumen, kaca pembesar, daun) — dekoratif */
export default function EmptyIllustration({ className = '' }) {
  return (
    <svg className={className} viewBox="0 0 220 150" width="180" height="123" aria-hidden="true" focusable="false">
      <ellipse cx="110" cy="134" rx="82" ry="9" fill="#e6efe9" />
      <circle cx="40" cy="38" r="22" fill="#eef7f1" />
      <circle cx="188" cy="56" r="14" fill="#fdf3d4" />
      {/* daun */}
      <path d="M168 118c-2-20 10-34 28-36-1 19-12 33-28 36z" fill="#9fd3b1" />
      <path d="M168 118c8-10 15-19 26-34" stroke="#1a7f45" strokeWidth="2" fill="none" strokeLinecap="round" />
      <path d="M44 122c-12-14-10-30 4-40 8 15 6 30-4 40z" fill="#c4e6cf" />
      {/* tumpukan dokumen */}
      <rect x="74" y="30" width="74" height="92" rx="9" fill="#d6e9dc" transform="rotate(-7 111 76)" />
      <rect x="70" y="26" width="76" height="94" rx="9" fill="#ffffff" stroke="#cfe3d6" strokeWidth="2" />
      <rect x="82" y="40" width="34" height="7" rx="3.5" fill="#1a7f45" />
      <rect x="82" y="56" width="52" height="5" rx="2.5" fill="#e3ece6" />
      <rect x="82" y="67" width="46" height="5" rx="2.5" fill="#e3ece6" />
      <rect x="82" y="78" width="50" height="5" rx="2.5" fill="#e3ece6" />
      <rect x="82" y="89" width="30" height="5" rx="2.5" fill="#e3ece6" />
      {/* kaca pembesar */}
      <circle cx="140" cy="92" r="17" fill="#ffffff" fillOpacity=".7" stroke="#14532d" strokeWidth="5" />
      <path d="M152 105l14 14" stroke="#14532d" strokeWidth="7" strokeLinecap="round" />
      {/* kilau */}
      <path d="M58 70l3-7 3 7 7 3-7 3-3 7-3-7-7-3z" fill="#e5c35c" />
      <path d="M176 28l2-4 2 4 4 2-4 2-2 4-2-4-4-2z" fill="#1a7f45" />
    </svg>
  );
}
