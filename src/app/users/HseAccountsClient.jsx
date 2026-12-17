'use client';

import { useState } from 'react';
import { UserPlus } from 'lucide-react';
import { Badge, DataTable } from '@/components/ui';
import HseAccountList from './HseAccountList';

export default function HseAccountsClient({ rows }) {
  const [open, setOpen] = useState(false);
  const site = rows.filter((r) => r.status);
  return (
    <div className="stack">
      <div className="toolbar">
        <div className="notice info" style={{ flex: 1 }}>
          <strong>{site.filter((r) => r.hasAccount).length} dari {site.length} HSE sudah punya akun.</strong> Orang baru ditambahkan dulu di menu Karyawan dengan jabatan Safety/HSE.
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setOpen(true)}><UserPlus size={17} /> Buat akun dari daftar</button>
      </div>
      <div className="card">
        <DataTable
          rows={rows}
          empty="Belum ada karyawan dengan jabatan Safety/HSE."
          columns={[
            { key: 'name', label: 'Nama', render: (r) => <div><strong>{r.name}</strong><div className="muted">{r.position}</div></div> },
            { key: 'site', label: 'Site', render: (r) => r.site?.name ?? '-' },
            { key: 'status', label: 'Status', render: (r) => (r.status ? <Badge value={r.status} /> : <span className="muted">HO, lewat Tambah pengguna</span>) },
            { key: 'email', label: 'Email login', render: (r) => r.email ?? '-' },
          ]}
        />
      </div>
      <HseAccountList open={open} onClose={() => setOpen(false)} rows={rows} />
    </div>
  );
}
