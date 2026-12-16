'use client';

import Link from 'next/link';
import { ArrowLeft, Construction } from 'lucide-react';

/** Menu yang masih dikembangkan: hanya sampai halaman peringatan, isinya buram dan tidak bisa dibuka. */
export default function DemoGate({ menu, children }) {
  return (
    <div className="demo-gate">
      <div className="demo-blur" inert>{children}</div>
      <div className="demo-cover">
        <section className="demo-card" aria-labelledby="demo-title">
          <span className="demo-icon"><Construction size={28} aria-hidden /></span>
          <span className="demo-label">Mode pengembangan</span>
          <h2 id="demo-title">{menu.label} belum siap dipakai</h2>
          <p>Menu ini masih disempurnakan dan belum bisa dibuka. Untuk pencatatan resmi, tetap gunakan cara yang berjalan sekarang sampai ada pemberitahuan dari HO HSE.</p>
          <div className="demo-actions">
            <Link className="btn btn-primary" href="/dashboard"><ArrowLeft size={16} aria-hidden /> Kembali ke Dashboard</Link>
          </div>
        </section>
      </div>
    </div>
  );
}
