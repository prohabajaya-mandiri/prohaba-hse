'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Archive, RefreshCw, Stethoscope } from 'lucide-react';
import { FormFields, useSubmit } from '@/components/ui';
import { useDialog } from '@/components/DialogProvider';
import { formatDate, iso, todayIso } from '@/lib/dates';
import { FU_DOCTOR_SLOTS, FU_DOCTORS } from '@/lib/domain/mcu';
import { LOCATIONS } from '@/lib/domain/permit-monitor';
import { BORONGAN_TYPES, CATEGORIES, CATEGORY_LABELS } from '@/lib/domain/personnel';
import { ARCHIVE_REASONS, findCrew, HEALTH_LABELS, inProgress, STAGES } from '@/lib/domain/workforce';

const url = (row) => `/api/personnel/monitor/${row.id}`;

function Actions({ busy, onCancel, label = 'Simpan' }) {
  return (
    <div className="modal-footer" style={{ padding: 0, marginTop: 16 }}>
      <button type="button" className="btn btn-ghost" onClick={onCancel}>Batal</button>
      <button className="btn btn-primary" disabled={busy}>{busy ? 'Menyimpan…' : label}</button>
    </div>
  );
}

const NEW_CREW = '+baru';

/** Dropdown mandor: pilihan terakhir menambah nama baru ke daftar. `own` = nilai orang ini yang tidak ada di daftar. */
function useCrewField(crews, setValues, own) {
  const { submit } = useSubmit();
  const { showPrompt } = useDialog();
  const [added, setAdded] = useState([]);
  const names = [...crews, ...[own, ...added].filter((n) => n && !findCrew(crews, n))];
  const add = async () => {
    const name = (await showPrompt('Nama mandor atau jenis harian', 'Tambah pilihan'))?.trim();
    const r = name && await submit('/api/personnel/monitor/crews', { body: { name } });
    if (!r?.name) return;
    setAdded((a) => [...a, r.name]);
    setValues((v) => ({ ...v, crew: r.name }));
  };
  // Memilih "tambah baru" membuka isian nama, bukan menyimpan teks pilihannya.
  const change = (values) => (update) => {
    if (update(values).crew === NEW_CREW) add();
    else setValues(update);
  };
  const field = { name: 'crew', label: 'Mandor / jenis harian', type: 'select', options: [...new Set(names)].map((n) => [n, n]).concat([[NEW_CREW, '+ Tambah pilihan baru…']]) };
  return { field, change };
}

export function CandidateForm({ crews, onDone }) {
  const { submit, busy } = useSubmit();
  const { showConfirm } = useDialog();
  const [values, setValues] = useState({ name: '', position: '', category: '', boronganType: '', crew: '', location: '', startDate: '', nik: '', phoneWa: '' });
  const crew = useCrewField(crews, setValues);
  const noCrew = (v) => !['MANPOWER', 'HARIAN_KANTOR'].includes(v.category);
  const save = async (e) => {
    e.preventDefault();
    const send = (acknowledge) => submit('/api/personnel/monitor', { body: { ...values, crew: noCrew(values) ? '' : values.crew, ...(acknowledge ? { acknowledge } : {}) }, confirm422: true });
    let r = await send(false);
    if (r?.needsConfirm) r = await showConfirm(r.message, 'Nama sudah ada') ? await send(true) : null;
    if (r?.id) onDone();
  };
  return (
    <form onSubmit={save}>
      <FormFields values={values} setValues={crew.change(values)} fields={[
        { name: 'name', label: 'Nama lengkap', required: true, hint: 'Otomatis disimpan dengan huruf besar.' },
        { name: 'position', label: 'Jabatan', required: true },
        { name: 'category', label: 'Calon untuk', type: 'select', options: CATEGORIES.map((c) => [c, CATEGORY_LABELS[c]]), required: true },
        { name: 'boronganType', label: 'Jenis borongan', type: 'select', options: BORONGAN_TYPES, required: true, hidden: (v) => v.category !== 'BORONGAN' },
        { ...crew.field, hidden: noCrew },
        { name: 'location', label: 'Posisi saat ini', type: 'select', options: LOCATIONS },
        { name: 'startDate', label: 'Tanggal datang', type: 'date', hint: 'Dipakai untuk NRP. Kosong berarti hari ini.' },
        { name: 'nik', label: 'NIK', hint: 'Boleh menyusul. Bila diisi, 16 digit.' },
        { name: 'phoneWa', label: 'No WhatsApp', type: 'tel' },
      ]} />
      <Actions busy={busy} onCancel={onDone} label="Tambah calon" />
    </form>
  );
}

const TEXTS = ['remark', 'inductionUrl', 'progressNote', 'checkNote'];

export function StageForm({ row, crews, candidate, onDone, onOpen }) {
  const { submit, busy } = useSubmit();
  const { showConfirm } = useDialog();
  const stages = candidate ? STAGES.slice(0, 1) : STAGES;
  const [before] = useState(() => ({
    ...Object.fromEntries(STAGES.flatMap(([k, d]) => [[k, Boolean(row[k])], [d, iso(row[d]) ?? '']])),
    permitEnd: iso(row.permitEnd) ?? '', location: row.location ?? '', ...Object.fromEntries(TEXTS.map((k) => [k, row[k] ?? ''])), crew: findCrew(crews, row.crew) ?? row.crew ?? '',
  }));
  const [values, setValues] = useState(before);
  const [checked, setChecked] = useState(false);
  const crew = useCrewField(crews, setValues, before.crew);
  const set = (patch) => setValues((v) => ({ ...v, ...patch }));
  const tick = (key, on) => set({ [key]: on, ...(key === 'released' && on && !before.released && before.permitEnd && before.permitEnd < todayIso() ? { permitEnd: '' } : {}) });
  const save = async (e) => {
    e.preventDefault();
    // Hanya isian yang berubah dikirim, supaya perubahan orang lain tidak tertimpa.
    const body = Object.fromEntries(Object.entries(values).filter(([k, v]) => v !== before[k]));
    if (checked) body.checked = true;
    if (!Object.keys(body).length || await submit(url(row), { method: 'PATCH', body })) onDone();
  };
  const renew = async () => {
    if (await showConfirm(`Mulai perpanjangan permit ${row.name}? Tahapan diulang dari MCU. Permit lama tersimpan di riwayat.`, 'Mulai perpanjangan') && await submit(url(row), { body: { action: 'RENEW' } })) onDone();
  };
  return (
    <form onSubmit={save} className="stack">
      <div className="row-actions" style={{ justifyContent: 'flex-start' }}>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => onOpen('mcu')}><Stethoscope size={15} /> {row.health === 'FOLLOW_UP' ? 'Hasil Follow Up' : 'Isi hasil MCU'}</button>
        {!candidate && !inProgress(row) && (row.released || row.end) && <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={renew}><RefreshCw size={15} /> Mulai perpanjangan</button>}
        <button type="button" className="btn btn-outline btn-sm" onClick={() => onOpen('archive')}><Archive size={15} /> Arsipkan</button>
      </div>
      <ol className="stage-list">
        <li className={['FIT', 'NORMAL'].includes(row.health) ? 'done' : ''}><span>Hasil MCU</span><strong>{HEALTH_LABELS[row.health]}</strong><span className="muted">{row.mcu?.mcuDate ? formatDate(row.mcu.mcuDate) : ''}</span></li>
        {stages.map(([key, date, label]) => (
          <li key={key} className={values[key] ? 'done' : ''}>
            <label><input type="checkbox" checked={values[key]} onChange={(e) => tick(key, e.target.checked)} /> {label}</label>
            <input type="date" className="form-input" aria-label={`Tanggal ${label}`} value={values[date]} onChange={(e) => { if (e.target.value && !values[key]) tick(key, true); set({ [date]: e.target.value }); }} />
          </li>
        ))}
      </ol>
      <FormFields values={values} setValues={crew.change(values)} fields={[
        ...(candidate ? [{ name: 'location', label: 'Posisi saat ini', type: 'select', options: LOCATIONS }, { name: 'remark', label: 'Keterangan' }]
          : [{ name: 'permitEnd', label: 'Permit berlaku s/d', type: 'date', hint: 'Tanpa tanggal ini, E-HSE tidak tahu kapan permit habis.' }, { name: 'inductionUrl', label: 'Link berkas induksi', type: 'url', placeholder: 'https://drive.google.com/…' }]),
        ...(row.category === 'STAFF' ? [] : [{ ...crew.field, span: true }]),
        { name: 'progressNote', label: 'Catatan progress', type: 'textarea', rows: 2, span: true },
        { name: 'checkNote', label: 'Catatan cek manual', type: 'textarea', rows: 2, span: true },
      ]} />
      <label className="check-row">
        <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
        <span>Sudah dicocokkan dengan tautan pantauan hari ini
          <span className="muted" style={{ display: 'block' }}>{row.checkedAt ? `Terakhir dicek ${formatDate(row.checkedAt)}${row.checkedBy ? ' oleh ' + row.checkedBy : ''}` : 'Belum pernah dicek.'}</span>
        </span>
      </label>
      <Actions busy={busy} onCancel={onDone} />
    </form>
  );
}

const SLOTS = Array.from({ length: FU_DOCTOR_SLOTS }, (_, i) => `fuDoctor${i + 1}`);

export function McuResultForm({ row, candidate, onDone }) {
  const { submit, busy } = useSubmit();
  const { showConfirm } = useDialog();
  const [values, setValues] = useState({ result: '', mcuDate: '', resultDate: '', clinic: '', fuDueDate: '', feedback: '', ...Object.fromEntries(SLOTS.map((s) => [s, ''])) });
  const followUp = (v) => v.result !== 'FOLLOW_UP';
  const save = async (e) => {
    e.preventDefault();
    const { result, mcuDate, resultDate, clinic, fuDueDate, feedback } = values;
    if (candidate && result === 'UNFIT' && !await showConfirm(`Hasil UNFIT memindahkan ${row.name} ke Arsip Karyawan. Lanjutkan?`, 'Calon UNFIT')) return;
    const body = { action: 'MCU', result, mcuDate, resultDate, clinic, feedback, ...(result === 'FOLLOW_UP' ? { fuDueDate, fuDoctors: SLOTS.map((s) => values[s]).filter(Boolean) } : {}) };
    if (await submit(url(row), { body, success: candidate && result === 'UNFIT' ? `${row.name} dipindahkan ke Arsip Karyawan.` : undefined })) onDone();
  };
  return (
    <form onSubmit={save}>
      {row.health === 'FOLLOW_UP' && <div className="notice info" style={{ marginBottom: 16 }}>Follow Up sebelumnya{row.mcu?.fuDoctors?.length ? `: ${row.mcu.fuDoctors.join(', ')}` : ' belum mencatat dokter'}. Isi hasil feedback terbaru dari Paramedic di sini.</div>}
      <FormFields values={values} setValues={setValues} fields={[
        { name: 'result', label: 'Hasil Feedback MCU Paramedic', type: 'select', options: [['FIT', 'FIT'], ['FOLLOW_UP', 'Follow Up'], ['UNFIT', 'UNFIT']], required: true, span: true },
        ...SLOTS.map((name, i) => ({ name, label: `Dokter ${i + 1}`, type: 'select', required: i === 0, hidden: (v) => followUp(v) || (i > 0 && !v[SLOTS[i - 1]]), options: FU_DOCTORS.filter((d) => d === values[name] || !SLOTS.some((s) => values[s] === d)) })),
        { name: 'fuDueDate', label: 'Batas Follow Up', type: 'date', hidden: followUp },
        { name: 'mcuDate', label: 'Tanggal MCU', type: 'date', max: todayIso() },
        { name: 'resultDate', label: 'Tanggal hasil keluar', type: 'date', max: todayIso() },
        { name: 'clinic', label: 'Klinik' },
        { name: 'feedback', label: 'Keterangan', type: 'textarea', rows: 2, span: true },
      ]} />
      <p className="form-hint">Dokumen dan rincian tahap MCU diisi di <Link href={`/mcu?personnelId=${row.id}`}>menu Medical Check Up</Link>.</p>
      <Actions busy={busy} onCancel={onDone} label="Simpan hasil" />
    </form>
  );
}

export function ArchiveForm({ row, archived, onDone }) {
  const { submit, busy } = useSubmit();
  const [values, setValues] = useState({ reason: archived ? row.reason : row.health === 'UNFIT' ? 'UNFIT' : '', date: archived ? iso(row.leftAt) ?? '' : '', note: archived ? row.archiveNote ?? '' : '' });
  const save = async (e) => {
    e.preventDefault();
    if (await submit(url(row), { body: { action: 'ARCHIVE', ...values } })) onDone();
  };
  return (
    <form onSubmit={save}>
      <FormFields values={values} setValues={setValues} fields={[
        { name: 'reason', label: 'Alasan', type: 'select', options: Object.entries(ARCHIVE_REASONS), required: true },
        { name: 'date', label: 'Tanggal keluar', type: 'date', hint: 'Boleh dikosongkan dan dilengkapi nanti.' },
        { name: 'note', label: 'Catatan', type: 'textarea', rows: 2, span: true },
      ]} />
      <Actions busy={busy} onCancel={onDone} label={archived ? 'Simpan' : 'Arsipkan'} />
    </form>
  );
}

export function RestoreForm({ row, onDone }) {
  const { submit, busy } = useSubmit();
  const [values, setValues] = useState({ date: '' });
  const save = async (e) => {
    e.preventDefault();
    const target = row.group === 'CALON' ? 'Calon' : row.category === 'STAFF' ? 'Staff' : 'Manpower';
    if (await submit(url(row), { body: { action: 'RESTORE', ...values }, success: `${row.name} kembali ke ${target}.` })) onDone();
  };
  return (
    <form onSubmit={save}>
      <FormFields values={values} setValues={setValues} columns={1} fields={[{ name: 'date', label: 'Tanggal kembali bekerja', type: 'date', hint: 'Kosongkan bila hanya salah arsip: penempatan lama dilanjutkan.' }]} />
      <Actions busy={busy} onCancel={onDone} label="Kembalikan" />
    </form>
  );
}
