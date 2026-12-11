'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ArrowRightLeft, Download, ExternalLink, FileSpreadsheet, ListChecks, Stethoscope, Undo2, UserPlus } from 'lucide-react';
import { DataTable, FilterBar, Modal, useSubmit } from '@/components/ui';
import { useDialog } from '@/components/DialogProvider';
import { formatDate } from '@/lib/dates';
import { labelOf } from '@/lib/labels';
import { ARCHIVE_REASONS, CANDIDATE_STEPS, EMPLOYEE_STATUSES, HEALTH_LABELS, migrationGaps, VIEWS } from '@/lib/domain/workforce';
import { BORONGAN_TYPES } from '@/lib/domain/personnel';
import { MONITOR_LINKS } from '@/lib/domain/permit-monitor';
import DecisionImport from './DecisionImport';
import MonitorImport from './MonitorImport';
import PersonnelForm, { EMPTY_PERSONNEL } from './PersonnelForm';
import { ArchiveForm, CandidateForm, McuResultForm, RestoreForm, StageForm } from './WorkforceForms';

const TONES = {
  AKTIF_BEKERJA: 'badge-success', MENUNGGU_PERMIT: 'badge-info', PERMIT_HABIS: 'badge-warning', UNFIT: 'badge-danger', TANPA_DATA: 'badge-gray',
  FIT: 'badge-success', FOLLOW_UP: 'badge-warning', PROSES: 'badge-info', MCU_ULANG: 'badge-info',
};
const Tag = ({ value, labels }) => <span className={`badge ${TONES[value] ?? 'badge-gray'}`}>{labels[value] ?? value}</span>;
const kindOf = (r) => labelOf(r.category) + (r.boronganType ? ` ${r.boronganType}` : '');

/** Tombol pilihan yang tersimpan di alamat halaman. */
function Choices({ label, param, options, reset = [] }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const current = params.get(param) ?? '';
  const href = (v) => {
    const next = new URLSearchParams(params.toString());
    if (v) next.set(param, v); else next.delete(param);
    reset.forEach((k) => next.delete(k));
    return `${pathname}?${next}`;
  };
  return (
    <nav className="choice-row" aria-label={label}>
      {options.map(([v, text, n]) => <Link key={v} href={href(v)} className={`choice ${current === v ? 'active' : ''}`} aria-current={current === v ? 'true' : undefined}>{text}<span>{n}</span></Link>)}
    </nav>
  );
}

function Checked({ r }) {
  return r.checkedAt ? <div className="muted" title={r.checkedBy ? `Dicek oleh ${r.checkedBy}` : undefined}>Dicek {formatDate(r.checkedAt)}</div> : null;
}

function Until({ date, left, missing }) {
  if (missing) return <span className="text-orange">Tanggal belum diisi</span>;
  if (!date) return '-';
  return <div>{formatDate(date)}<div className={left < 0 ? 'text-red' : left <= 30 ? 'text-orange' : 'muted'}>{left < 0 ? `lewat ${-left} hari` : left === 0 ? 'berakhir hari ini' : `${left} hari lagi`}</div></div>;
}

function Health({ r }) {
  const m = r.mcu;
  const sub = r.health === 'FOLLOW_UP' && m?.result === 'FOLLOW_UP' ? (m.fuDoctors.length ? m.fuDoctors.join(', ') : null)
    : r.health === 'FIT' && m?.result === 'FIT' && m.validUntil ? `s/d ${formatDate(m.validUntil)}` : m?.result === 'PENDING' && r.health !== 'PROSES' ? 'MCU baru diproses' : null;
  return <div><Tag value={r.health} labels={HEALTH_LABELS} />{sub && <div className="muted">{sub}</div>}</div>;
}

export default function WorkforceClient({ view, data, crews, links, sites, siteId, canAdd, canEdit, canImport, canEmployment, identityLater }) {
  const router = useRouter();
  const { submit, busy } = useSubmit();
  const { showAlert, showConfirm } = useDialog();
  const [open, setOpen] = useState(null); // { kind, row }
  const close = () => setOpen(null);
  const show = (kind, row = null) => (e) => { e.stopPropagation(); setOpen({ kind, row }); };
  const act = (row, body, success) => submit(`/api/personnel/monitor/${row.id}`, { body, success });
  const migrate = (row) => async (e) => {
    e.stopPropagation();
    const gaps = migrationGaps(row, row.health);
    if (gaps.length) return showAlert(`${row.name} belum bisa dimigrasi: ${gaps.join('; ')}.`, 'Belum bisa migrasi');
    const target = row.category === 'STAFF' ? 'Staff' : 'Manpower';
    if (await showConfirm(`Migrasi ${row.name} (${kindOf(row)}) ke ${target}? Hasil MCU dan FAR 92 ikut terbawa.`, 'Migrasi calon')) await act(row, { action: 'MIGRATE' }, `${row.name} sekarang ada di ${target}.`);
  };

  const person = { key: 'name', label: 'Nama', render: (r) => <div><strong>{r.name}</strong><div className="muted">{r.nrp ? `NRP ${r.nrp}` : 'NRP belum ada'}</div></div> };
  const position = { key: 'position', label: 'Jabatan' };
  const health = { key: 'health', label: 'Hasil MCU', render: (r) => <Health r={r} /> };
  const manage = { key: 'manage', label: '', render: (r) => <button type="button" className="btn btn-outline btn-sm" onClick={show('stage', r)} aria-label={`Tahapan ${r.name}`}><ListChecks size={15} /> Tahapan</button> };

  const columns = view === 'CALON' ? [
    person, position,
    { key: 'kind', label: 'Calon', render: (r) => <div>{kindOf(r)}{r.crew && !kindOf(r).toUpperCase().includes(r.crew.toUpperCase()) && <div className="muted">{r.crew}</div>}</div> },
    health,
    { key: 'far92', label: 'FAR 92', render: (r) => <input type="checkbox" checked={Boolean(r.far92)} disabled={!canEdit || busy} aria-label={`FAR 92 ${r.name}`} onClick={(e) => e.stopPropagation()} onChange={(e) => submit(`/api/personnel/monitor/${r.id}`, { method: 'PATCH', body: { far92: e.target.checked } })} /> },
    { key: 'step', label: 'Tindak lanjut', render: (r) => {
      if (!canEdit || ['SIAP', 'FAR92'].includes(r.step)) return CANDIDATE_STEPS[r.step];
      return <button type="button" className="btn btn-outline btn-sm" onClick={show('mcu', r)}><Stethoscope size={15} /> {r.step === 'FOLLOW_UP' ? 'Hasil Follow Up' : 'Isi hasil MCU'}</button>;
    } },
    ...(canEdit ? [{ ...manage, render: (r) => (
      <div className="row-actions">
        {manage.render(r)}
        <button type="button" className={`btn btn-sm ${r.step === 'SIAP' ? 'btn-primary' : 'btn-outline'}`} disabled={busy} onClick={migrate(r)}><ArrowRightLeft size={15} /> Migrasi</button>
      </div>
    ) }] : []),
  ] : view === 'ARSIP' ? [
    person, position,
    { key: 'kind', label: 'Kelompok', render: kindOf },
    { key: 'reason', label: 'Alasan', render: (r) => <div><span className={`badge ${r.reason.startsWith('UNFIT') ? 'badge-danger' : 'badge-gray'}`}>{ARCHIVE_REASONS[r.reason]}</span>{r.archiveNote && <div className="muted">{r.archiveNote}</div>}</div> },
    { key: 'leftAt', label: 'Tanggal keluar', render: (r) => (r.leftAt ? formatDate(r.leftAt) : <span className="muted">Belum diisi</span>) },
    ...(canEdit ? [{ key: 'manage', label: '', render: (r) => (
      <div className="row-actions">
        <button type="button" className="btn btn-ghost btn-sm" onClick={show('archive', r)}>Lengkapi</button>
        <button type="button" className="btn btn-outline btn-sm" onClick={show('restore', r)}><Undo2 size={15} /> Kembalikan</button>
      </div>
    ) }] : []),
  ] : [
    person,
    { ...position, render: (r) => <div>{r.position}{view !== 'STAFF' && <div className="muted">{kindOf(r)}</div>}</div> },
    ...(view === 'MANPOWER' ? [{ key: 'crew', label: 'Mandor', render: (r) => r.crew ?? '-' }] : []),
    { key: 'status', label: 'Status', render: (r) => <div><Tag value={r.status} labels={EMPLOYEE_STATUSES} />{r.workStatus !== 'ACTIVE' && <div className="muted">{labelOf(r.workStatus)}</div>}</div> },
    { key: 'end', label: 'Permit berlaku s/d', render: (r) => <div><Until date={r.end} left={r.endLeft} missing={r.dateMissing} /><Checked r={r} /></div> },
    health,
    ...(canEdit ? [manage] : []),
  ];

  const labels = view === 'CALON' ? CANDIDATE_STEPS : view === 'ARSIP' ? ARCHIVE_REASONS : EMPLOYEE_STATUSES;
  const row = open?.row;
  const titles = {
    candidate: ['Tambah calon', 'NRP dibuat otomatis. NIK dan data lain bisa dilengkapi nanti di profil.'],
    person: ['Tambah karyawan', 'Satu NIK hanya untuk satu profil. NRP dibuat otomatis.'],
    stage: [`Tahapan ${row?.name ?? ''}`, 'Semua tanggal boleh dikosongkan dan dilengkapi nanti.'],
    mcu: [`Hasil MCU ${row?.name ?? ''}`, 'Tersimpan juga di menu Medical Check Up.'],
    archive: [`${view === 'ARSIP' ? 'Lengkapi arsip' : 'Arsipkan'} ${row?.name ?? ''}`, 'Profil dan riwayatnya tetap tersimpan.'],
    restore: [`Kembalikan ${row?.name ?? ''}`, 'Karyawan kembali ke daftar sebelumnya.'],
    sheet: ['Import spreadsheet Tabang', 'Sheet STAFF, MANPOWER, dan CALON dibaca sekaligus. Hasilnya ditinjau dulu sebelum disimpan.'],
    decision: ['Import keputusan karyawan', 'Untuk karyawan lama yang tetap, cuti, out, resign, atau non aktif. Hasilnya ditinjau dulu sebelum disimpan.'],
  };
  const wide = ['person', 'sheet', 'decision'].includes(open?.kind);

  return (
    <div className="stack">
      {view === 'MANPOWER' && (
        <>
          <Choices label="Jenis manpower" param="jenis" reset={['borongan', 'status']} options={[['', 'Semua manpower', data.everyone], ...['HARIAN_KANTOR', 'MANPOWER', 'BORONGAN'].map((k) => [k, labelOf(k), data.kinds[k] ?? 0])]} />
          {data.jenis === 'BORONGAN' && <Choices label="Jenis borongan" param="borongan" reset={['status']} options={[['', 'Semua borongan', data.kinds.BORONGAN ?? 0], ...BORONGAN_TYPES.map((t) => [t, t, data.types[t] ?? 0])]} />}
        </>
      )}
      <FilterBar filters={[{ type: 'search', label: 'Cari', placeholder: 'Nama, NRP, jabatan, mandor' }, { name: 'status', label: view === 'CALON' ? 'Tindak lanjut' : view === 'ARSIP' ? 'Alasan' : 'Status', type: 'select', allLabel: `Semua (${data.total})`, options: Object.entries(labels).filter(([k]) => data.statuses[k] || data.status === k).map(([k, l]) => [k, `${l} (${data.statuses[k] ?? 0})`]) }]}>
        <a className="btn btn-outline" href="/api/personnel/monitor/export"><Download size={16} /> Export</a>
        {canImport && <button type="button" className="btn btn-outline" onClick={show(view === 'ARSIP' ? 'decision' : 'sheet')}><FileSpreadsheet size={16} /> {view === 'ARSIP' ? 'Import keputusan' : 'Import spreadsheet'}</button>}
        {view === 'CALON' ? canEdit && <button type="button" className="btn btn-primary" onClick={show('candidate')}><UserPlus size={16} /> Tambah calon</button>
          : view !== 'ARSIP' && canAdd && <button type="button" className="btn btn-primary" onClick={show('person')}><UserPlus size={16} /> Tambah</button>}
      </FilterBar>
      {view !== 'ARSIP' && MONITOR_LINKS.some(([k]) => links?.[k]) && (
        <div className="row-actions" style={{ justifyContent: 'flex-start' }} aria-label="Tautan pantauan">
          <span className="muted">Cek manual:</span>
          {MONITOR_LINKS.filter(([k]) => links[k]).map(([k, label]) => <a key={k} className="btn btn-outline btn-sm" href={links[k]} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} /> {label}</a>)}
        </div>
      )}

      <div className="card">
        <DataTable rows={data.rows} columns={columns} empty={`Belum ada data ${VIEWS[view]} sesuai filter.`} onRowClick={(r) => router.push(`/personnel/${r.id}?dari=${encodeURIComponent(window.location.search.slice(1))}`)} />
      </div>

      <Modal open={Boolean(open)} onClose={close} title={titles[open?.kind]?.[0] ?? ''} subtitle={titles[open?.kind]?.[1]} size={wide ? 'modal-xl' : 'modal-lg'}>
        {open?.kind === 'candidate' && <CandidateForm crews={crews} onDone={close} />}
        {open?.kind === 'person' && <PersonnelForm initial={{ ...EMPTY_PERSONNEL, siteId, category: view === 'STAFF' ? 'STAFF' : data.jenis || 'MANPOWER' }} sites={sites.filter((s) => s.isActive)} canMedical canBank canEmployment={canEmployment} identityLater={identityLater} onDone={(r) => { close(); router.push('/personnel/' + r.id); }} />}
        {open?.kind === 'stage' && <StageForm row={row} crews={crews} candidate={view === 'CALON'} onDone={close} onOpen={(kind) => setOpen({ kind, row })} />}
        {open?.kind === 'mcu' && <McuResultForm row={row} candidate={view === 'CALON'} onDone={close} />}
        {open?.kind === 'archive' && <ArchiveForm row={row} archived={view === 'ARSIP'} onDone={close} />}
        {open?.kind === 'restore' && <RestoreForm row={row} onDone={close} />}
        {open?.kind === 'sheet' && <MonitorImport onDone={close} />}
        {open?.kind === 'decision' && <DecisionImport onDone={close} />}
      </Modal>
    </div>
  );
}
