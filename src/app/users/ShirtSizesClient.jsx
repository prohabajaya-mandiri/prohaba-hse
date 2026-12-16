'use client';

import Link from 'next/link';
import { Download } from 'lucide-react';
import { Card, DataTable } from '@/components/ui';
import { shirtTotals } from '@/lib/domain/hse-account';

export default function ShirtSizesClient({ rows }) {
  const totals = shirtTotals(rows);
  const filled = rows.filter((r) => r.shirtSize).length;
  return (
    <div className="stack">
      <div className="toolbar">
        <div className="notice info" style={{ flex: 1 }}>
          <strong>{filled} dari {rows.length} orang HSE sudah ada ukurannya.</strong> Terisi otomatis dari formulir data HSE. Untuk HO, isi lewat Edit di halaman karyawannya.
        </div>
        <a className="btn btn-outline" href="/api/users/shirt-sizes"><Download size={16} /> Export Excel</a>
      </div>
      <Card title="Jumlah pesanan">
        {totals.length === 0 ? <span className="muted">Belum ada ukuran yang diisi.</span> : (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>{totals.map(([size, n]) => <span key={size} className="chip"><strong>{size}</strong>&nbsp;× {n}</span>)}</div>
        )}
      </Card>
      <div className="card">
        <DataTable rows={rows} empty="Belum ada orang HSE." columns={[
          { key: 'name', label: 'Nama', render: (r) => <div>{r.personnelId ? <Link href={`/personnel/${r.personnelId}`}><strong>{r.name}</strong></Link> : <strong>{r.name}</strong>}<div className="muted">{r.position}</div></div> },
          { key: 'site', label: 'Site', render: (r) => r.site?.name ?? '-' },
          { key: 'shirtSize', label: 'Ukuran baju', render: (r) => r.shirtSize || '-' },
        ]} />
      </div>
    </div>
  );
}
