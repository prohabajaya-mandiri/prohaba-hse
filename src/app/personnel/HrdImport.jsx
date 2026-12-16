'use client';

import { useState } from 'react';
import { Upload } from 'lucide-react';
import { DataTable, useSubmit } from '@/components/ui';
import { useDialog } from '@/components/DialogProvider';
import { todayIso } from '@/lib/dates';
import { sheetRows } from '@/lib/domain/hrd-import';
import { labelOf } from '@/lib/labels';

const FIELD = { site: 'Site', position: 'Jabatan', status: 'Status' };
const ORDER = ['ERROR', 'ASK', 'RESTORE', 'CHANGE', 'NEW', 'SKIP', 'SAME'];
const SAVES = ['CHANGE', 'RESTORE', 'NEW'];

async function readWorkbook(file) {
  const XLSX = await import('xlsx');
  const wb = XLSX.read(await file.arrayBuffer());
  const rows = [], ignored = [];
  for (const name of wb.SheetNames) {
    const sheet = wb.Sheets[name];
    if (!sheet['!ref']) continue;
    const grid = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: '', blankrows: true });
    const found = sheetRows(name, grid, XLSX.utils.decode_range(sheet['!ref']).s.r);
    if (found) rows.push(...found); else ignored.push(name);
  }
  if (!rows.length) throw new Error('Tidak ada sheet dengan judul kolom NAMA dan JABATAN di file ini.');
  return { rows, ignored };
}

export default function HrdImport({ onDone }) {
  const { submit, busy } = useSubmit();
  const { showAlert, showConfirm } = useDialog();
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [input, setInput] = useState({ rows: null, choices: {}, targets: {} });
  const [marks, setMarks] = useState({}); // centang yang diubah pengguna
  const [archive, setArchive] = useState({});
  const [effectiveDate, setEffectiveDate] = useState(todayIso);

  const check = async (next) => {
    const r = await submit('/api/personnel/hrd', { body: { mode: 'preview', ...next }, refresh: false });
    if (!r) return;
    setInput(next);
    setPreview(r);
    setArchive((a) => Object.fromEntries(Object.entries(a).filter(([id]) => r.missing.some((p) => p.id === id))));
  };
  const pick = async (f) => {
    setPreview(null);
    setMarks({});
    setArchive({});
    try {
      const { rows, ignored } = await readWorkbook(f);
      setFile({ name: f.name, ignored });
      await check({ rows, choices: {}, targets: {} });
    } catch (e) {
      setFile(null);
      await showAlert(e.message, 'File tidak dapat dibaca');
    }
  };
  const set = (field, key, value) => {
    const next = { ...input[field] };
    if (value) next[key] = value; else delete next[key];
    check({ ...input, [field]: next });
  };

  const rows = preview?.rows ?? [];
  // Pengaktifan dari Arsip tidak dicentang otomatis: orangnya pernah keluar, jadi harus dipastikan.
  const ticked = (r) => SAVES.includes(r.kind) && (marks[r.key] ?? r.kind !== 'RESTORE');
  const apply = rows.filter(ticked).map((r) => r.key);
  const ask = rows.filter((r) => r.kind === 'ASK').length;
  const leaving = Object.keys(archive).length;
  const learned = rows.some((r) => r.similar && input.choices[r.key] === r.match?.id);
  const count = (...kinds) => rows.filter((r) => kinds.includes(r.kind)).length;
  const shown = rows.filter((r) => r.kind !== 'SAME' || r.warnings.length || r.similar).sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));

  const commit = async () => {
    const parts = [apply.length && `${apply.length} baris dari file`, leaving && `${leaving} staff diarsipkan`].filter(Boolean).join(' dan ') || 'pasangan nama yang dipilih';
    if (!(await showConfirm(`Simpan ${parts}? Perpindahan site berlaku mulai ${effectiveDate.split('-').reverse().join('-')}.`, 'Simpan data HRD'))) return;
    const r = await submit('/api/personnel/hrd', { body: { mode: 'commit', ...input, version: preview.version, apply, archive, effectiveDate } });
    if (!r) return;
    await showAlert(!(apply.length + leaving) ? 'Pasangan nama disimpan dan dipakai lagi pada file berikutnya.' : `${r.updated} diperbarui, ${r.created} staff baru, ${r.restored} diaktifkan lagi, ${r.archived} diarsipkan.`, 'Import selesai');
    onDone();
  };

  const result = (r) => (
    <div>
      {r.kind === 'ERROR' && <span className="text-red">{r.errors.join(' ')}</span>}
      {r.kind === 'ASK' && <span className="text-orange">{r.needSite ? 'Pilih site tujuannya' : 'Pilih pasangannya'}</span>}
      {r.kind === 'NEW' && <span className="text-green">Staff baru di {r.site} · {r.position} · {labelOf(r.status)}. NIK menyusul.</span>}
      {r.kind === 'RESTORE' && <span className="text-orange">Ada di Arsip ({labelOf(r.match.workStatus)}, {r.match.site}). Centang bila memang bekerja lagi.</span>}
      {r.kind === 'SKIP' && <span className="muted">Dilewati</span>}
      {r.kind === 'SAME' && <span className="muted">Tidak ada perubahan</span>}
      {r.changes.map(([k, a, b]) => <div key={k}>{FIELD[k]}: <span className="muted">{labelOf(a) || 'kosong'}</span> → <strong>{labelOf(b)}</strong></div>)}
      {r.warnings.map((w) => <div key={w} className="text-orange">{w}</div>)}
    </div>
  );
  const pair = (r) => {
    const chosen = input.choices[r.key];
    const askPair = r.kind === 'ASK' && !r.needSite;
    return (
      <div className="stack" style={{ gap: 6 }}>
        {(askPair || chosen || r.similar) && (
          <select className="form-select" aria-label={`Pasangan ${r.name}`} disabled={busy} value={chosen ?? r.match?.id ?? ''} onChange={(e) => set('choices', r.key, e.target.value)}>
            <option value="">{askPair ? '— Pilih —' : 'Cocokkan otomatis'}</option>
            {r.match && <option value={r.match.id}>{r.match.name} ({r.match.site})</option>}
            {r.candidates.filter((c) => c.id !== r.match?.id).map((c) => <option key={c.id} value={c.id}>{c.name} ({c.site}{c.left ? ', Arsip' : ''})</option>)}
            <option value="new">Staff baru</option>
            <option value="skip">Lewati</option>
          </select>
        )}
        {r.sites.length > 1 && (r.needSite || input.targets[r.key]) && (
          <select className="form-select" aria-label={`Site tujuan ${r.name}`} disabled={busy} value={input.targets[r.key] ?? ''} onChange={(e) => set('targets', r.key, e.target.value)}>
            <option value="">— Site tujuan —</option>
            {r.sites.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        )}
      </div>
    );
  };

  return (
    <div className="stack">
      <div className="notice info">Unggah file DATA KARYAWAN dari HRD apa adanya: satu sheet per site, dengan kolom NAMA, JABATAN, dan KETERANGAN. Yang dicocokkan hanya site, jabatan, dan status. Ejaan nama dan NIP tetap mengikuti aplikasi.</div>
      <div className="toolbar">
        <label className="btn btn-primary" style={{ cursor: 'pointer' }}>
          <Upload size={16} /> Pilih file .xlsx
          <input type="file" hidden accept=".xlsx" onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; if (f) pick(f); }} />
        </label>
        {file && <span className="muted">{file.name}</span>}
        <div className="spacer" />
        <div className="form-group">
          <label className="form-label" htmlFor="hrd-date">Pindah site berlaku mulai</label>
          <input id="hrd-date" type="date" className="form-input" max={todayIso()} value={effectiveDate} onChange={(e) => setEffectiveDate(e.target.value)} />
        </div>
      </div>
      {file?.ignored.length > 0 && <div className="notice">Sheet dilewati karena tidak memuat kolom NAMA dan JABATAN: {file.ignored.join(', ')}.</div>}
      {busy && !preview && <div className="muted">Mencocokkan data…</div>}
      {preview && (
        <>
          <div className="kpi-grid">
            <div className="kpi-card navy"><div className="kpi-label">Sudah sama</div><div className="kpi-value">{count('SAME')}</div></div>
            <div className="kpi-card green"><div className="kpi-label">Berubah</div><div className="kpi-value">{count('CHANGE', 'RESTORE')}</div></div>
            <div className="kpi-card green"><div className="kpi-label">Staff baru</div><div className="kpi-value">{count('NEW')}</div></div>
            <div className="kpi-card yellow"><div className="kpi-label">Perlu dipilih</div><div className="kpi-value">{ask}</div></div>
            <div className="kpi-card red"><div className="kpi-label">Tidak tercantum</div><div className="kpi-value">{preview.missing.length}</div></div>
          </div>
          <div style={{ maxHeight: 380, overflowY: 'auto' }}>
            <DataTable rows={shown} rowKey={(r) => r.sheet + r.row} empty="Semua baris sudah sama dengan data di aplikasi."
              columns={[
                { key: 'tick', label: 'Simpan', render: (r) => (SAVES.includes(r.kind) ? <input type="checkbox" aria-label={`Simpan ${r.name}`} checked={ticked(r)} disabled={busy} onChange={(e) => setMarks({ ...marks, [r.key]: e.target.checked })} /> : null) },
                { key: 'name', label: 'Nama di file HRD', render: (r) => (<div><strong>{r.name}</strong><div className="muted">{r.sheet} baris {r.row}</div></div>) },
                { key: 'result', label: 'Hasil', render: result },
                { key: 'pair', label: 'Pasangan di aplikasi', render: pair },
              ]} />
          </div>
          {preview.missing.length > 0 && (
            <div>
              <strong>Staff aktif yang tidak tercantum di file</strong>
              <p className="muted">Biarkan bila masih bekerja. Yang diarsipkan tetap tersimpan dan bisa dikembalikan.</p>
              <DataTable rows={preview.missing} columns={[
                { key: 'name', label: 'Nama', render: (p) => <strong>{p.name}</strong> },
                { key: 'site', label: 'Site' },
                { key: 'position', label: 'Jabatan' },
                { key: 'workStatus', label: 'Status', render: (p) => labelOf(p.workStatus) },
                { key: 'act', label: 'Tindakan', render: (p) => (
                  <select className="form-select" aria-label={`Tindakan ${p.name}`} disabled={busy} value={archive[p.id] ?? ''} onChange={(e) => { const next = { ...archive }; if (e.target.value) next[p.id] = e.target.value; else delete next[p.id]; setArchive(next); }}>
                    <option value="">Biarkan</option>
                    <option value="NONAKTIF">Arsipkan: Non Aktif</option>
                    <option value="RESIGN">Arsipkan: Resign</option>
                    <option value="PHK">Arsipkan: PHK</option>
                  </select>
                ) },
              ]} />
            </div>
          )}
          <div className="modal-footer" style={{ padding: 0 }}>
            <button type="button" className="btn btn-ghost" onClick={onDone}>Batal</button>
            <button type="button" className="btn btn-primary" disabled={busy || !effectiveDate || ask > 0 || !(apply.length + leaving || learned)} onClick={commit}>
              {ask > 0 ? `Pilih ${ask} baris dulu` : busy ? 'Memproses…' : apply.length + leaving ? `Simpan ${apply.length + leaving} orang` : learned ? 'Simpan pasangan nama' : 'Tidak ada perubahan'}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
