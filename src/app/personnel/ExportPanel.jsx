'use client';

import { useState } from 'react';
import { Download } from 'lucide-react';
import { addDays, formatDate, iso, toDate, todayIso } from '@/lib/dates';
import { COLUMN_GROUPS, DATA_KINDS, DEFAULT_GROUPS } from '@/lib/domain/personnel-groups';

const FORMATS = { EXCEL: ['Excel', 'Untuk merapikan data, lalu unggah lagi'], PDF: ['PDF', 'Laporan untuk weekly meeting'] };
const toggle = (list, key) => (list.includes(key) ? list.filter((k) => k !== key) : [...list, key]);

function periods() {
  const now = toDate(todayIso());
  return { minggu: [addDays(now, -6), now], lalu: [addDays(now, -13), addDays(now, -7)], bulan: [toDate(todayIso().slice(0, 8) + '01'), now] };
}

/** counts: { STAFF: { siteId: jumlah }, MANPOWER: { siteId: jumlah } } */
export default function ExportPanel({ sites, siteId: initialSite, view, counts, canBank, onDone }) {
  const [kinds, setKinds] = useState(Object.hasOwn(DATA_KINDS, view) ? [view] : Object.keys(DATA_KINDS));
  const [formats, setFormats] = useState(['EXCEL', 'PDF']);
  const [groups, setGroups] = useState(DEFAULT_GROUPS);
  const [siteId, setSiteId] = useState(initialSite);
  const [period, setPeriod] = useState('minggu');
  const [custom, setCustom] = useState(() => periods().minggu.map(iso));

  const ranges = periods();
  const [from, to] = period === 'pilih' ? custom : ranges[period].map(iso);
  const count = (kind) => (siteId ? counts[kind][siteId] ?? 0 : Object.values(counts[kind]).reduce((a, b) => a + b, 0));
  const total = kinds.reduce((n, k) => n + count(k), 0);
  const badDates = !from || !to || from > to;

  const run = () => {
    const params = new URLSearchParams({ data: kinds.join(','), dari: from, sampai: to, ...(siteId ? { siteId } : {}) });
    if (formats.includes('PDF')) window.open(`/personnel/laporan?${params}&cetak=1`, '_blank');
    if (formats.includes('EXCEL')) {
      const a = document.createElement('a');
      a.href = `/api/personnel/report?${params}&kolom=${groups.join(',')}`;
      a.download = '';
      a.click();
    }
    onDone();
  };

  const tile = (list, set, key, label, hint) => (
    <label key={key} className={`pick-tile ${list.includes(key) ? 'on' : ''}`}>
      <input type="checkbox" checked={list.includes(key)} onChange={() => set(toggle(list, key))} />
      <span><strong>{label}</strong><small>{hint}</small></span>
    </label>
  );
  const range = (key) => ranges[key].map((d) => formatDate(d, { day: 'numeric', month: 'short' })).join(' - ');

  return (
    <div className="stack" style={{ gap: 20 }}>
      <fieldset className="pick"><legend>Data</legend><div className="pick-two">{Object.entries(DATA_KINDS).map(([k, label]) => tile(kinds, setKinds, k, label, `${count(k)} orang`))}</div></fieldset>
      <fieldset className="pick"><legend>Format</legend><div className="pick-two">{Object.entries(FORMATS).map(([k, [label, hint]]) => tile(formats, setFormats, k, label, hint))}</div></fieldset>
      <div className="pick-two fields">
        <div className="form-group">
          <label className="form-label" htmlFor="exp-site">Site</label>
          <select id="exp-site" className="form-select" value={siteId} onChange={(e) => setSiteId(e.target.value)}>
            {sites.length !== 1 && <option value="">Semua site</option>}
            {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="exp-period">Periode masuk dan keluar</label>
          <select id="exp-period" className="form-select" value={period} onChange={(e) => setPeriod(e.target.value)}>
            <option value="minggu">7 hari terakhir ({range('minggu')})</option>
            <option value="lalu">7 hari sebelumnya ({range('lalu')})</option>
            <option value="bulan">Bulan ini ({range('bulan')})</option>
            <option value="pilih">Pilih tanggal</option>
          </select>
        </div>
      </div>
      {period === 'pilih' && (
        <div className="pick-two">
          {['Dari', 'Sampai'].map((label, i) => (
            <div key={label} className="form-group">
              <label className="form-label" htmlFor={`exp-${i}`}>{label}</label>
              <input id={`exp-${i}`} type="date" className="form-input" max={todayIso()} value={custom[i]} onChange={(e) => setCustom(custom.map((d, j) => (j === i ? e.target.value : d)))} />
            </div>
          ))}
        </div>
      )}
      {formats.includes('EXCEL') && (
        <fieldset className="pick">
          <legend>Kolom di Excel</legend>
          <div className="pick-chips">
            {Object.entries(COLUMN_GROUPS).filter(([k]) => k !== 'rekening' || canBank).map(([k, label]) => (
              <label key={k} className={`pick-chip ${groups.includes(k) ? 'on' : ''}`}><input type="checkbox" checked={groups.includes(k)} disabled={k === 'wajib'} onChange={() => setGroups(toggle(groups, k))} />{label}</label>
            ))}
          </div>
          <p className="form-hint">Excel berisi NIK dan alamat lengkap. PDF tidak memuatnya.</p>
        </fieldset>
      )}
      <div className="modal-footer" style={{ alignItems: 'center' }}>
        <span className="muted" style={{ marginRight: 'auto' }}>{total} karyawan, {formats.length} file</span>
        <button type="button" className="btn btn-outline" onClick={onDone}>Batal</button>
        <button type="button" className="btn btn-primary" disabled={!total || !formats.length || badDates} onClick={run}><Download size={16} /> Unduh</button>
      </div>
    </div>
  );
}
