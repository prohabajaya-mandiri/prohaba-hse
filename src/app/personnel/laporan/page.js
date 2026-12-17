import { redirect } from 'next/navigation';
import { canSyncPersonnel } from '@/lib/access';
import { formatDate, TIMEZONE, tzLabel } from '@/lib/dates';
import { DUE_DAYS, isStaff, missingFields, periodLabel } from '@/lib/domain/personnel-export';
import { DATA_KINDS } from '@/lib/domain/personnel-groups';
import { labelOf } from '@/lib/labels';
import { query, requirePage } from '@/lib/page';
import { loadReport } from '@/lib/services/personnel-sync';
import { InputError } from '@/lib/validation';
import PrintBar from './PrintBar';
import { REPORT_CSS } from './style';

export const metadata = { title: 'Laporan Mingguan Karyawan' };

export default async function ReportPage({ searchParams }) {
  const user = await requirePage('/personnel');
  if (!canSyncPersonnel(user)) redirect('/personnel');
  const q = await query(searchParams);
  let data;
  try {
    data = await loadReport(user, q);
  } catch (e) {
    if (e instanceof InputError) redirect('/personnel');
    throw e;
  }
  const { options, people, now, site, report } = data;
  const { totals } = report;
  const clock = new Date().toLocaleTimeString('id-ID', { timeZone: TIMEZONE, hour: '2-digit', minute: '2-digit' });
  const max = Math.max(1, ...report.sites.map((s) => s.total));
  // Ringkasan harus muat satu halaman: makin banyak site, makin pendek dua daftar di bawahnya.
  const top = Math.max(3, 10 - report.sites.length);
  const topMoves = Math.max(2, Math.floor(top * 0.7));
  // Yang masih bisa dicegah didahulukan, lalu yang paling baru lewat.
  const soon = report.soon.slice(0, Math.max(top - report.expired.length, Math.ceil(top / 2)));
  const expired = report.expired.slice(Math.max(0, report.expired.length - (top - soon.length)));
  const due = [...expired, ...soon];
  const moves = [...report.joined.map((p) => ({ ...p, date: p.startDate, on: true })), ...report.left];

  return (
    <div className="lap">
      <style>{REPORT_CSS}</style>
      <PrintBar auto={q.cetak === '1'} />
      <main className="lap-sheet">
        <header className="lap-head">
          <img src="/brand/prohaba-hse-logo.png" alt="" />
          <div><h1>Laporan Mingguan Karyawan</h1><p>PT Prohaba Jaya Mandiri, {site ? `site ${site.name}` : 'semua site'}</p></div>
          <div className="lap-period"><b>{periodLabel(options.from, options.to)}</b><p>Data per {formatDate(now)}, {clock} {tzLabel()}</p></div>
        </header>

        <div className="lap-kpi">
          {[[totals.total, 'Total karyawan'], ...options.kinds.map((k) => [totals[k.toLowerCase()], DATA_KINDS[k]]), [totals.joined, 'Masuk'], [totals.left, 'Keluar']].map(([n, label]) => <div key={label}><b>{n}</b><span>{label}</span></div>)}
        </div>

        <h2>Jumlah per site<span className="lap-legend"><i className="staff" />Staff<i className="manpower" />Manpower</span></h2>
        <table className="lap-sites">
          <thead><tr><th>Site</th><th className="bar">Komposisi</th><th>Staff</th><th>Manpower</th><th>Total</th><th>Masuk</th><th>Keluar</th><th>Cuti / sakit</th><th>Data belum lengkap</th></tr></thead>
          <tbody>
            {report.sites.map((s) => (
              <tr key={s.code}>
                <td><b>{s.code}</b> {s.name}</td>
                <td className="bar"><span>{s.staff > 0 && <i className="staff" style={{ width: `${(s.staff / max) * 100}%` }} />}{s.manpower > 0 && <i className="manpower" style={{ width: `${(s.manpower / max) * 100}%` }} />}</span></td>
                <td>{s.staff}</td><td>{s.manpower}</td><td><b>{s.total}</b></td><td>{s.joined || '-'}</td><td>{s.left || '-'}</td><td>{s.away || '-'}</td>
                <td>{s.incomplete ? <b className="warn">{s.incomplete} orang</b> : 'Lengkap'}</td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr><td>Total</td><td />{['staff', 'manpower', 'total', 'joined', 'left', 'away'].map((f) => <td key={f}>{totals[f]}</td>)}<td>{totals.incomplete} orang</td></tr></tfoot>
        </table>

        <div className="lap-two">
          <section>
            <h2>MCU dan permit<small>{report.expired.length} lewat, {report.soon.length} habis dalam {DUE_DAYS} hari</small></h2>
            <table className="lap-light">
              <thead><tr><th>Nama</th><th>Site</th><th>Jenis</th><th>Berlaku s/d</th><th>Sisa</th></tr></thead>
              <tbody>
                {due.map((x) => <tr key={x.name + x.kind + x.siteCode}><td>{x.name}</td><td>{x.siteCode}</td><td>{x.kind}</td><td className="d">{formatDate(x.end)}</td><td>{x.days < 0 ? <b className="late">Lewat {-x.days} hari</b> : x.days === 0 ? <b className="warn">Hari ini</b> : `${x.days} hari`}</td></tr>)}
                {!due.length && <tr><td colSpan={5} className="dim">Tidak ada yang lewat atau segera habis.</td></tr>}
              </tbody>
            </table>
            <More n={report.expired.length + report.soon.length - due.length} />
          </section>
          <section>
            <h2>Masuk dan keluar<small>{moves.length} orang</small></h2>
            <table className="lap-light">
              <thead><tr><th /><th>Nama</th><th>Site</th><th>Tanggal</th></tr></thead>
              <tbody>
                {moves.slice(0, topMoves).map((p, i) => <tr key={i}><td><span className={`tag ${p.on ? 'ok' : 'wait'}`}>{p.on ? 'Masuk' : 'Keluar'}</span></td><td>{p.name}<div className="dim">{p.position}{p.on ? '' : `, ${String(p.reason).toLowerCase()}`}</div></td><td>{p.siteCode}</td><td className="d">{formatDate(p.date)}</td></tr>)}
                {!moves.length && <tr><td colSpan={4} className="dim">Tidak ada pergerakan pada periode ini.</td></tr>}
              </tbody>
            </table>
            <More n={moves.length - topMoves} />
          </section>
        </div>

        {options.kinds.map((k) => <NameList key={k} title={`Daftar ${DATA_KINDS[k].toLowerCase()}`} people={people.filter((p) => isStaff(p) === (k === 'STAFF'))} sites={report.sites} now={now} />)}
      </main>
    </div>
  );
}

const More = ({ n }) => (n > 0 ? <p className="lap-more">dan {n} lainnya</p> : null);

function Until({ value, now }) {
  if (!value) return <span className="dim">-</span>;
  const days = (new Date(value) - now) / 86400000;
  return days <= DUE_DAYS ? <b className={days < 0 ? 'late' : 'warn'}>{formatDate(value)}</b> : formatDate(value);
}

function NameList({ title, people, sites, now }) {
  if (!people.length) return null;
  const groups = [...sites, { code: '', name: 'Belum ada site' }].map((s) => ({ ...s, people: people.filter((p) => p.siteCode === s.code) })).filter((s) => s.people.length);
  return (
    <section className="lap-names">
      <h2>{title}<small>{people.length} orang</small></h2>
      <table>
        <thead><tr><th className="n">No</th><th>Nama</th><th>NIP / NRP</th><th>Jabatan</th><th>Mulai kerja</th><th>Status</th><th>MCU s/d</th><th>Permit s/d</th><th>Belum diisi</th></tr></thead>
        {groups.map((s) => (
          <tbody key={s.code}>
            <tr className="site"><td colSpan={9}>{s.code} {s.name}<span>{s.people.length} orang</span></td></tr>
            {s.people.map((p, i) => (
              <tr key={p.id}>
                <td className="n">{i + 1}</td><td><b>{p.name}</b></td><td>{p.employeeNo || <span className="dim">-</span>}</td><td>{p.position}</td><td className="d">{formatDate(p.startDate)}</td>
                <td><span className={`tag ${p.workStatus === 'ACTIVE' ? 'ok' : 'wait'}`}>{p.workStatus === 'ACTIVE' ? 'Aktif' : labelOf(p.workStatus)}</span></td>
                <td className="d"><Until value={p.mcuEnd} now={now} /></td><td className="d"><Until value={p.permitEnd} now={now} /></td><td className="warn">{missingFields(p).join(', ')}</td>
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </section>
  );
}
