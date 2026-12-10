'use client';

import { useState } from 'react';
import { Upload } from 'lucide-react';
import { DataTable, useSubmit } from '@/components/ui';
import { useDialog } from '@/components/DialogProvider';
import { formatDate } from '@/lib/dates';
import { ARCHIVE_REASONS } from '@/lib/domain/workforce';

const ORDER = ['ERROR', 'IN_ARCHIVE', 'ARCHIVE', 'LEAVE', 'SAME'];

/** Sheet dikenali dari kolom NAMA dan KEPUTUSAN ANDA; kolom TANGGAL opsional. */
async function readDecisions(file) {
  const XLSX = await import('xlsx');
  const wb = XLSX.read(await file.arrayBuffer());
  for (const name of wb.SheetNames) {
    const grid = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: '' });
    const clean = (r) => r.map((v) => String(v).trim().toUpperCase().replace(/\s+/g, ' '));
    const top = grid.findIndex((r) => clean(r).includes('NAMA') && clean(r).some((h) => h.startsWith('KEPUTUSAN')));
    if (top < 0) continue;
    const header = clean(grid[top]);
    const at = { name: header.indexOf('NAMA'), decision: header.findIndex((h) => h.startsWith('KEPUTUSAN')), date: header.indexOf('TANGGAL') };
    return grid.slice(top + 1).map((r, i) => ({ row: top + i + 2, name: String(r[at.name]).trim(), decision: String(r[at.decision]).trim(), date: at.date < 0 ? '' : r[at.date] })).filter((r) => r.name);
  }
  throw new Error('Kolom NAMA dan KEPUTUSAN ANDA tidak ditemukan di file ini.');
}

export default function DecisionImport({ onDone }) {
  const { submit, busy } = useSubmit();
  const { showAlert } = useDialog();
  const [file, setFile] = useState('');
  const [rows, setRows] = useState(null);
  const [preview, setPreview] = useState(null);

  const pick = async (f) => {
    setPreview(null);
    setFile(f.name);
    try {
      const next = await readDecisions(f);
      setRows(next);
      setPreview(await submit('/api/personnel/monitor/decisions', { body: { mode: 'preview', rows: next }, refresh: false }));
    } catch (e) {
      await showAlert(e.message, 'File tidak dapat dibaca');
    }
  };
  const commit = async () => {
    const r = await submit('/api/personnel/monitor/decisions', { body: { mode: 'commit', rows } });
    if (!r) return;
    await showAlert(`${r.archived} orang dipindahkan ke Arsip, ${r.leave} orang ditandai cuti, ${r.skipped} baris tidak mengubah data.`, 'Import selesai');
    onDone();
  };
  const effect = (r) => ({
    ERROR: <span className="text-red">{r.error} Baris ini dilewati.</span>,
    IN_ARCHIVE: <span className="text-orange">Sudah ada di Arsip. Kembalikan dari Arsip bila masih bekerja.</span>,
    ARCHIVE: `Masuk Arsip: ${ARCHIVE_REASONS[r.decision]}`,
    LEAVE: 'Tetap di daftar, ditandai Cuti',
    SAME: <span className="muted">Tidak ada perubahan</span>,
  })[r.effect];
  const n = (preview?.summary.ARCHIVE ?? 0) + (preview?.summary.LEAVE ?? 0);

  return (
    <div className="stack">
      <div className="toolbar">
        <label className="btn btn-primary" style={{ cursor: 'pointer' }}>
          <Upload size={16} /> Pilih file .xlsx
          <input type="file" hidden accept=".xlsx" onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; if (f) pick(f); }} />
        </label>
        <span className="muted">{file || 'File dengan kolom Nama dan Keputusan Anda'}</span>
      </div>
      {busy && !preview && <div className="muted">Mencocokkan data…</div>}
      {preview && (
        <>
          <div className="kpi-grid">
            <div className="kpi-card navy"><div className="kpi-label">Masuk Arsip</div><div className="kpi-value">{preview.summary.ARCHIVE ?? 0}</div></div>
            <div className="kpi-card green"><div className="kpi-label">Ditandai cuti</div><div className="kpi-value">{preview.summary.LEAVE ?? 0}</div></div>
            <div className="kpi-card yellow"><div className="kpi-label">Tidak berubah</div><div className="kpi-value">{(preview.summary.SAME ?? 0) + (preview.summary.IN_ARCHIVE ?? 0)}</div></div>
            <div className="kpi-card red"><div className="kpi-label">Dilewati</div><div className="kpi-value">{preview.summary.ERROR ?? 0}</div></div>
          </div>
          <div style={{ maxHeight: 420, overflowY: 'auto' }}>
            <DataTable rows={[...preview.rows].sort((a, b) => ORDER.indexOf(a.effect) - ORDER.indexOf(b.effect))} rowKey={(r) => r.row} columns={[
              { key: 'name', label: 'Nama', render: (r) => <div><strong>{r.name}</strong>{r.position && <div className="muted">{r.position}</div>}</div> },
              { key: 'raw', label: 'Keputusan' },
              { key: 'date', label: 'Tanggal', render: (r) => (r.date ? formatDate(r.date) : '-') },
              { key: 'effect', label: 'Hasil', render: effect },
            ]} />
          </div>
          <div className="modal-footer" style={{ padding: 0 }}>
            <button type="button" className="btn btn-ghost" onClick={onDone}>Batal</button>
            <button type="button" className="btn btn-primary" disabled={busy || !n} onClick={commit}>{busy ? 'Memproses…' : n ? `Terapkan ke ${n} orang` : 'Tidak ada perubahan'}</button>
          </div>
        </>
      )}
    </div>
  );
}
