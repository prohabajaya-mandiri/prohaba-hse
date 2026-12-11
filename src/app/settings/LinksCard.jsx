'use client';

import { useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { Card, useSubmit } from '@/components/ui';
import { MONITOR_LINKS } from '@/lib/domain/permit-monitor';

/** Tombol rujukan di Master Data Karyawan Tabang. Isian kosong = tombol tidak tampil. */
export default function LinksCard({ links, canEdit }) {
  const { submit, busy } = useSubmit();
  const [values, setValues] = useState(links);
  const dirty = MONITOR_LINKS.some(([k]) => values[k] !== links[k]);
  const save = async (e) => {
    e.preventDefault();
    await submit('/api/personnel/monitor/links', { method: 'PUT', body: Object.fromEntries(MONITOR_LINKS.map(([k]) => [k, values[k].trim()])) });
  };
  return (
    <Card title="Tautan pantauan (Tabang)">
      <form onSubmit={save} className="stack">
        <p className="muted" style={{ margin: 0 }}>Tampil sebagai tombol di Master Data Karyawan untuk cek manual. Kosongkan untuk menyembunyikan tombolnya.</p>
        {MONITOR_LINKS.map(([k, label]) => (
          <label key={k} className="form-group">
            <span className="form-label">{label}</span>
            <div style={{ display: 'flex', gap: 8 }}>
              <input type="url" className="form-input" value={values[k]} readOnly={!canEdit} placeholder="https://script.google.com/…" onChange={(e) => setValues((v) => ({ ...v, [k]: e.target.value }))} />
              {links[k] && <a className="btn btn-ghost btn-sm" href={links[k]} target="_blank" rel="noopener noreferrer" title={`Buka ${label}`}><ExternalLink size={15} /></a>}
            </div>
          </label>
        ))}
        {canEdit && <div className="row-actions"><button type="submit" className="btn btn-primary btn-sm" disabled={busy || !dirty}>Simpan tautan</button></div>}
      </form>
    </Card>
  );
}
