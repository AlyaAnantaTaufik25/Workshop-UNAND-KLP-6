import { useState } from 'react';
import './avatar.css';

export default function AvatarFace({ user, src, inisial }) {
  const foto = src ?? user?.fotoProfil;
  const [gagal, setGagal] = useState(null);
  const teks = inisial ?? user?.inisial ?? user?.inisialAvatar ?? '';
  if (foto && gagal !== foto) {
    return <img className="av-img" src={foto} alt="" loading="lazy" decoding="async" onError={() => setGagal(foto)} />;
  }
  return teks;
}
