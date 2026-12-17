'use client';

import { useState } from 'react';
import { ArrowRight, Upload } from 'lucide-react';
import { DataTable, useSubmit } from '@/components/ui';
import { useDialog } from '@/components/DialogProvider';
import { readImportGrid } from '@/lib/domain/personnel';
import { syncRows } from '@/lib/domain/personnel-groups';

async function readFile(file) {
  const XLSX = await import('xlsx');
  const wb = XLSX.read(await file.arrayBuffer());
  const sheets = wb.SheetNames.filter((n) => wb.Sheets[n]['!ref']).map((name) => ({ name, rows: readImportGrid(XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: '', raw: true, blankrows: true, range: 0 })) }));
  const found = syncRows(sheets);
  if (!found.items.length && !found.same) throw new Error('File ini bukan hasil Export dari aplikasi. Unduh dulu lewat tombol Export, lalu perbaiki file itu.');
  return found;
}

export default function SyncPanel({ onDone }) {
  const { submit, busy } = useSubmit();
  const { showAlert, showConfirm } = useDialog();
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [marks, setMarks] = useState({}); // centang yang diubah pengguna

  const pick = async (f) => {
    setPreview(null);
    setMarks({});
    try {
      const found = await readFile(f);
      setFile({ name: f.name, ...found });
      setPreview(found.items.length ? await submit('/api/personnel/sync', { body: { mode: 'preview', items: found.items }, refresh: false }) : { rows: [] });
    } catch (e) {
      setFile(null);
      await showAlert(e.message, 'File tidak dapat dibaca');
    }
  };

  const rows = preview?.rows ?? [];
  const keyOf = (r, c) => `${r.code}|${c.field}`;
  // Yang berubah juga di aplikasi, atau filenya tanpa isi awal, harus dipastikan sendiri.
  const ticked = (r, c) => !r.errors.length && (marks[keyOf(r, c)] ?? (!c.conflict && file.hasBase));
  const all = rows.flatMap((r) => r.changes.map((c) => ({ r, c })));
  const apply = all.filter(({ r, c }) => ticked(r, c)).map(({ r, c }) => keyOf(r, c));
  const people = new Set(apply.map((k) => k.split('|')[0])).size;
  const conflicts = all.filter(({ c }) => c.conflict).length;
  const wrong = rows.filter((r) => r.errors.length).length;

  const commit = async () => {
    if (!(await showConfirm(`Simpan ${apply.length} perubahan pada ${people} karyawan?`, 'Sinkron data'))) return;
    const r = await submit('/api/personnel/sync', { body: { mode: 'commit', items: file.items, version: preview.version, apply } });
    if (!r) return;
    await showAlert(`${r.fields} isian pada ${r.saved} karyawan diperbarui.`, 'Sinkron selesai');
    onDone();
  };

  const change = (r, c) => (
    <label key={c.field} className="sync-change">
      <input type="checkbox" checked={ticked(r, c)} disabled={busy || r.errors.length > 0} onChange={(e) => setMarks({ ...marks, [keyOf(r, c)]: e.target.checked })} />
      <span>
        {c.label}: <span className="muted">{c.from ?? 'kosong'}</span> <ArrowRight size={13} aria-label="menjadi" /> <strong>{c.to}</strong>
        {c.conflict && <span className="text-orange sync-note">Sudah diubah juga di aplikasi setelah file diunduh.</span>}
      </span>
    </label>
  );

  return (
    <div className="stack">
      <div className="notice info">Unduh lewat Export, perbaiki di Excel, simpan, lalu unggah di sini. Sel yang dikosongkan dan baris yang dihapus tidak menghapus data.</div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <label className="btn btn-primary" style={{ cursor: 'pointer' }}>
          <Upload size={16} /> Pilih file .xlsx
          <input type="file" hidden accept=".xlsx" onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; if (f) pick(f); }} />
        </label>
        {file && <span className="muted">{file.name}</span>}
      </div>
      {busy && !preview && <div className="muted">Membandingkan data…</div>}
      {file && preview && (
        <>
          <div className="kpi-grid">
            <div className="kpi-card navy"><div className="kpi-label">Tidak diubah</div><div className="kpi-value">{file.same}</div></div>
            <div className="kpi-card green"><div className="kpi-label">Isian berubah</div><div className="kpi-value">{all.length}</div></div>
            <div className="kpi-card yellow"><div className="kpi-label">Berubah di dua tempat</div><div className="kpi-value">{conflicts}</div></div>
            <div className="kpi-card red"><div className="kpi-label">Perlu diperbaiki</div><div className="kpi-value">{wrong}</div></div>
          </div>
          {!file.hasBase && <div className="notice">Isi awal file tidak ditemukan, jadi dibandingkan dengan data sekarang. Centang sendiri yang benar.</div>}
          {file.unknown.length > 0 && <div className="notice">Baris tanpa Kode Data dilewati: {file.unknown.slice(0, 10).join(', ')}{file.unknown.length > 10 ? ` dan ${file.unknown.length - 10} lainnya` : ''}. Karyawan baru ditambahkan lewat Import Excel.</div>}
          <div style={{ maxHeight: 400, overflowY: 'auto' }}>
            <DataTable rows={rows} rowKey={(r) => r.at} empty="Tidak ada perubahan di file ini."
              columns={[
                { key: 'name', label: 'Nama', render: (r) => (<div><strong>{r.name}</strong><div className="muted">{r.site} · {r.at}</div></div>) },
                { key: 'changes', label: 'Perubahan', render: (r) => (
                  <div className="stack" style={{ gap: 8 }}>
                    {r.changes.map((c) => change(r, c))}
                    {r.errors.map((e) => <div key={e} className="text-red">{e}</div>)}
                    {r.warnings.map((w) => <div key={w} className="text-orange">{w}</div>)}
                  </div>
                ) },
              ]} />
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-ghost" onClick={onDone}>Batal</button>
            <button type="button" className="btn btn-primary" disabled={busy || !apply.length} onClick={commit}>{busy ? 'Memproses…' : apply.length ? `Simpan ${apply.length} perubahan` : 'Tidak ada perubahan'}</button>
          </div>
        </>
      )}
    </div>
  );
}
