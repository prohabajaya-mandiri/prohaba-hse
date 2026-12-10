'use client';

import { useState } from 'react';
import { Upload } from 'lucide-react';
import { DataTable, useSubmit } from '@/components/ui';
import { useDialog } from '@/components/DialogProvider';
import { MONITOR_GROUPS } from '@/lib/domain/permit-monitor';
import { labelOf } from '@/lib/labels';

const FIELD = { nrp: 'NRP', name: 'Nama', position: 'Jabatan', category: 'Kategori', boronganType: 'Jenis borongan' };
const ORDER = ['ERROR', 'ASK', 'OTHER_SITE', 'MIGRATED', 'SIMILAR', 'CHOSEN', 'NEW', 'NAME', 'NRP'];

/** Ambil baris ketiga sheet. Baris judul dicari dari kolom NRP & NAMA; tautan berkas dibaca dari selnya. */
async function readWorkbook(file) {
  const XLSX = await import('xlsx');
  const wb = XLSX.read(await file.arrayBuffer());
  const rows = [];
  for (const group of Object.keys(MONITOR_GROUPS)) {
    const name = wb.SheetNames.find((n) => n.trim().toUpperCase() === group);
    if (!name) throw new Error(`Sheet ${group} tidak ditemukan di file ini.`);
    const sheet = wb.Sheets[name];
    const grid = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: '', blankrows: true });
    const first = XLSX.utils.decode_range(sheet['!ref']).s.r;
    const clean = (v) => String(v).trim().toUpperCase().replace(/\s+/g, ' ');
    const top = grid.findIndex((r) => r.map(clean).includes('NRP') && r.map(clean).includes('NAMA'));
    if (top < 0) throw new Error(`Judul kolom NRP dan NAMA tidak ditemukan di sheet ${group}.`);
    const header = grid[top].map(clean);
    const link = header.indexOf('LINK BERKAS INDUKSI');
    grid.slice(top + 1).forEach((r, i) => {
      if (!String(r[header.indexOf('NAMA')]).trim() && !String(r[header.indexOf('NRP')]).trim()) return;
      const at = first + top + 1 + i;
      const cell = link >= 0 ? sheet[XLSX.utils.encode_cell({ r: at, c: link })] : null;
      const url = cell?.l?.Target ?? cell?.f?.match(/^HYPERLINK\("([^"]+)"/i)?.[1];
      rows.push({ group, row: at + 1, values: Object.fromEntries(header.map((h, c) => [h, r[c] ?? '']).filter(([h]) => h)), ...(url ? { url } : {}) });
    });
  }
  return rows;
}

export default function MonitorImport({ onDone }) {
  const { submit, busy } = useSubmit();
  const { showAlert } = useDialog();
  const [fileName, setFileName] = useState('');
  const [preview, setPreview] = useState(null);
  const [input, setInput] = useState({ rows: null, choices: {}, sheetNames: false, startDate: '2026-12-01' });

  const check = async (next) => {
    setInput(next);
    if (!next.rows || !next.startDate) return;
    const r = await submit('/api/personnel/monitor/import', { body: { mode: 'preview', ...next }, refresh: false });
    if (r) setPreview(r);
  };
  const pick = async (file) => {
    setPreview(null);
    setFileName(file.name);
    try {
      await check({ ...input, choices: {}, rows: await readWorkbook(file) });
    } catch (e) {
      await showAlert(e.message, 'File tidak dapat dibaca');
    }
  };
  const commit = async () => {
    const r = await submit('/api/personnel/monitor/import', { body: { mode: 'commit', ...input } });
    if (!r) return;
    await showAlert(`${r.updated} orang diperbarui, ${r.created} orang baru ditambahkan, ${r.skipped} baris dilewati.`, 'Import selesai');
    onDone();
  };
  const choose = (nrp, value) => {
    const choices = { ...input.choices };
    if (value) choices[nrp] = value; else delete choices[nrp];
    check({ ...input, choices });
  };

  const s = preview?.summary;
  const result = (r) => {
    if (r.kind === 'ERROR') return <span className="text-red">{r.errors.join(' ')}</span>;
    if (r.kind === 'OTHER_SITE') return <span className="text-orange">{r.match.name} tercatat di site {r.match.site}. Mutasikan ke Tabang dulu, lalu import ulang.</span>;
    if (r.kind === 'MIGRATED') return <span className="text-orange">Sudah dimigrasi di E-HSE, jadi dilewati.</span>;
    if (r.match) return (
      <div>
        {r.kind === 'SIMILAR' ? <span className="text-orange">Nama mirip: {r.match.name}</span> : <span className="text-green">Diperbarui{r.match.name !== r.name ? `: ${r.match.name}` : ''}</span>}
        {r.match.left && <div className="text-orange">Ada di Arsip. Kembalikan dari Arsip bila bekerja lagi.</div>}
        {r.changes.map(([k, a, b]) => <div key={k} className="muted">{FIELD[k]}: {labelOf(a) || 'kosong'} → {labelOf(b) || 'kosong'}</div>)}
      </div>
    );
    return <span>{r.kind === 'ASK' ? 'Pilih pasangannya' : 'Orang baru'}</span>;
  };
  const pair = (r) => {
    if (!['ASK', 'NEW', 'SIMILAR', 'CHOSEN'].includes(r.kind)) return null;
    const near = r.candidates;
    const rest = preview.outside.filter((p) => !near.some((c) => c.id === p.id) && p.id !== r.match?.id);
    return (
      <select className="form-select" aria-label={`Pasangan ${r.name}`} disabled={busy} value={input.choices[r.nrp] ?? (r.kind === 'ASK' ? '' : r.match?.id ?? 'new')} onChange={(e) => choose(r.nrp, e.target.value)}>
        {r.kind === 'ASK' && <option value="">— Pilih —</option>}
        <option value="new">Orang baru</option>
        {r.match && <option value={r.match.id}>{r.match.name}</option>}
        {near.length > 0 && <optgroup label="Nama mirip">{near.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>}
        {rest.length > 0 && <optgroup label="Lainnya di E-HSE">{rest.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>}
      </select>
    );
  };

  return (
    <div className="stack">
      <div className="notice info">Di Google Sheets pilih File → Download → Microsoft Excel (.xlsx), lalu unggah file itu di sini. Isi spreadsheet menggantikan tahapan dan hasil MCU yang sudah tercatat di E-HSE untuk orang yang sama.</div>
      <div className="toolbar">
        <label className="btn btn-primary" style={{ cursor: 'pointer' }}>
          <Upload size={16} /> Pilih file .xlsx
          <input type="file" hidden accept=".xlsx" onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; if (f) pick(f); }} />
        </label>
        {fileName && <span className="muted">{fileName}</span>}
        <div className="spacer" />
        <div className="form-group">
          <label className="form-label" htmlFor="mi-start">Tanggal mulai bila NRP tidak memuat tanggal</label>
          <input id="mi-start" type="date" className="form-input" value={input.startDate} onChange={(e) => check({ ...input, startDate: e.target.value })} />
        </div>
      </div>
      <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <input type="checkbox" checked={input.sheetNames} onChange={(e) => check({ ...input, sheetNames: e.target.checked })} />
        Samakan juga ejaan nama dengan spreadsheet
      </label>
      {busy && !preview && <div className="muted">Mencocokkan data…</div>}
      {preview && (
        <>
          <div className="kpi-grid">
            <div className="kpi-card green"><div className="kpi-label">Diperbarui</div><div className="kpi-value">{s.update}</div></div>
            <div className="kpi-card navy"><div className="kpi-label">Orang baru</div><div className="kpi-value">{s.create}</div></div>
            <div className="kpi-card yellow"><div className="kpi-label">Perlu dipilih</div><div className="kpi-value">{s.ask}</div></div>
            <div className="kpi-card red"><div className="kpi-label">Dilewati</div><div className="kpi-value">{s.skip}</div></div>
          </div>
          <div style={{ maxHeight: 420, overflowY: 'auto' }}>
            <DataTable rows={[...preview.rows].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind))} rowKey={(r) => r.group + r.row}
              columns={[
                { key: 'group', label: 'Sheet', render: (r) => `${MONITOR_GROUPS[r.group]} ${r.row}` },
                { key: 'nrp', label: 'NRP' },
                { key: 'name', label: 'Nama di spreadsheet' },
                { key: 'result', label: 'Hasil', render: result },
                { key: 'pair', label: 'Pasangan di E-HSE', render: pair },
              ]} />
          </div>
          {preview.outside.length > 0 && (
            <details>
              <summary>{preview.outside.length} karyawan Tabang tidak ada di spreadsheet. Datanya tidak diubah dan tetap ada di daftar karyawan.</summary>
              <p className="muted" style={{ marginTop: 8 }}>{preview.outside.map((p) => p.name).join(', ')}</p>
            </details>
          )}
          <div className="modal-footer" style={{ padding: 0 }}>
            <button type="button" className="btn btn-ghost" onClick={onDone}>Batal</button>
            <button type="button" className="btn btn-primary" disabled={busy || s.ask > 0 || !(s.update + s.create)} onClick={commit}>{s.ask > 0 ? `Pilih ${s.ask} pasangan dulu` : busy ? 'Memproses…' : `Simpan ${s.update + s.create} orang`}</button>
          </div>
        </>
      )}
    </div>
  );
}
