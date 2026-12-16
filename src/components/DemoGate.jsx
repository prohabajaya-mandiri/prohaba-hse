'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ArrowLeft, Construction, Eye } from 'lucide-react';

// Menu demo yang sudah dibuka; peringatan muncul lagi setelah halaman dimuat ulang. Hanya diubah di browser.
const opened = new Set();

/** Menu yang masih dikembangkan: isinya diburamkan di balik peringatan sampai pengguna memilih membuka demonya. */
export default function DemoGate({ menu, children }) {
  const [open, setOpen] = useState(() => opened.has(menu.key));
  if (open) {
    return (
      <>
        <div className="demo-strip no-print" role="note"><Construction size={16} aria-hidden /> <span><strong>Mode demo.</strong> Menu {menu.label} masih dikembangkan. Isinya belum menjadi acuan resmi.</span></div>
        {children}
      </>
    );
  }
  return (
    <div className="demo-gate">
      <div className="demo-blur" inert>{children}</div>
      <div className="demo-cover">
        <section className="demo-card" aria-labelledby="demo-title">
          <span className="demo-icon"><Construction size={28} aria-hidden /></span>
          <span className="demo-label">Mode pengembangan</span>
          <h2 id="demo-title">{menu.label} belum siap dipakai</h2>
          <p>Menu ini masih disempurnakan dan baru bisa dilihat sebagai demo. Untuk pencatatan resmi, tetap gunakan cara yang berjalan sekarang sampai ada pemberitahuan dari HO HSE.</p>
          <div className="demo-actions">
            <Link className="btn btn-primary" href="/dashboard"><ArrowLeft size={16} aria-hidden /> Kembali ke Dashboard</Link>
            <button type="button" className="btn btn-outline" onClick={() => { opened.add(menu.key); setOpen(true); }}><Eye size={16} aria-hidden /> Lihat demo</button>
          </div>
        </section>
      </div>
    </div>
  );
}
