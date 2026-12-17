'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { Printer } from 'lucide-react';

export default function PrintBar({ auto }) {
  useEffect(() => {
    if (!auto) return;
    let live = true;
    document.fonts.ready.then(() => live && window.print());
    return () => { live = false; };
  }, [auto]);
  return (
    <div className="lap-bar">
      <span>Pilih <b>Simpan sebagai PDF</b> sebagai printernya, kertas A4 mendatar.</span>
      <Link className="btn btn-outline" href="/personnel">Kembali</Link>
      <button type="button" className="btn btn-primary" onClick={() => window.print()}><Printer size={16} /> Simpan PDF</button>
    </div>
  );
}
