'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ClipboardCheck, Copy, ExternalLink, MessageCircle } from 'lucide-react';
import { Badge, Card, DataTable, DeleteButton, Modal, PersonnelPicker, useSubmit } from '@/components/ui';
import { useDialog } from '@/components/DialogProvider';
import { apiFetch } from '@/lib/client-api';
import { formatDate } from '@/lib/dates';
import { waNumber } from '@/lib/domain/registration';

const formUrl = () => `${window.location.origin}/data-hse`;
const waLink = (phone, message) => `https://wa.me/${waNumber(phone) ?? ''}?text=${encodeURIComponent(message)}`;

const formMessage = () => `Halo rekan-rekan HSE site,

Mohon isi data diri dan ukuran baju lewat link berikut, sekaligus membuat akun login aplikasi E-HSE:
${formUrl()}

Siapkan KTP. Akun aktif setelah diperiksa HO HSE.`;

const activeMessage = (r) => `Halo ${r.name}, akun E-HSE Anda sudah aktif.

Login di ${window.location.origin}/login
Email: ${r.email}
Kata sandi: ${r.password}

Kata sandi bisa diganti di menu Profil.`;

const returnMessage = (r) => `Halo ${r.name}, data HSE Anda perlu diperbaiki:
${r.note}

Mohon isi ulang formulirnya dengan nama dan email yang sama:
${formUrl()}`;

export default function HseAccountsClient({ rows }) {
  const { submit, busy } = useSubmit();
  const { showAlert } = useDialog();
  const [share, setShare] = useState(null);
  const [review, setReview] = useState(null);
  const [person, setPerson] = useState(null);
  const [note, setNote] = useState('');

  const openReview = async (row) => {
    try {
      const data = await (await apiFetch(`/api/users/hse-requests/${row.request.id}`)).json();
      setNote('');
      setPerson(data.match);
      setReview(data);
    } catch (e) {
      await showAlert(e.message, 'Gagal');
    }
  };

  const decide = async (decision) => {
    if (decision === 'KEMBALIKAN' && !note.trim()) return showAlert('Tulis dulu apa yang perlu diperbaiki.', 'Catatan kosong');
    const r = await submit(`/api/users/hse-requests/${review.id}`, { body: { decision, note, ...(decision === 'SETUJUI' ? { personnelId: person.id } : {}) } });
    if (!r) return;
    setReview(null);
    setShare(r.approved
      ? { title: `Akun ${r.name} aktif`, subtitle: 'Beri tahu yang bersangkutan', message: activeMessage(r), phone: r.phoneWa, once: true }
      : { title: 'Isian dikembalikan', subtitle: r.name, message: returnMessage(r), phone: r.phoneWa });
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(share.message);
      setShare((s) => ({ ...s, copied: true }));
    } catch {
      await showAlert('Salin manual dari kotak teks.', 'Tidak bisa menyalin');
    }
  };

  const waiting = rows.filter((r) => r.status === 'TERISI').length;
  const site = rows.filter((r) => r.status);
  const active = site.filter((r) => r.status === 'AKUN_AKTIF').length;

  return (
    <div className="stack">
      <Card title="Formulir data HSE" actions={(
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <a className="btn btn-outline" href="/data-hse" target="_blank" rel="noreferrer"><ExternalLink size={16} /> Lihat formulir</a>
          <button type="button" className="btn btn-primary" onClick={() => setShare({ title: 'Bagikan formulir', subtitle: 'Satu link untuk semua HSE site', message: formMessage() })}><MessageCircle size={16} /> Bagikan link</button>
        </div>
      )}>
        Satu link untuk semua HSE site, cukup dibagikan ke grup WhatsApp. <strong>{active} dari {site.length} HSE sudah punya akun{waiting > 0 ? `, ${waiting} isian perlu diperiksa` : ''}.</strong>
      </Card>
      <div className="card">
        <DataTable
          rows={rows}
          empty="Belum ada karyawan dengan jabatan Safety/HSE."
          columns={[
            { key: 'name', label: 'Nama', render: (r) => <div><strong>{r.name}</strong><div className="muted">{r.position}</div>{!r.personnelId && <div className="muted">Belum cocok dengan data karyawan</div>}</div> },
            { key: 'site', label: 'Site', render: (r) => r.site?.name ?? '-' },
            { key: 'status', label: 'Status', render: (r) => (r.status ? (
              <div>
                <Badge value={r.status} />
                {r.status === 'TERISI' && <div className="muted">Diisi {formatDate(r.request.createdAt)}</div>}
                {r.status === 'DIKEMBALIKAN' && <div className="muted">{r.request.decisionNote}</div>}
              </div>
            ) : <span className="muted">HO, lewat Tambah pengguna</span>) },
            { key: 'email', label: 'Email login', render: (r) => r.email ?? '-' },
            { key: 'act', label: 'Aksi', render: (r) => r.request && (
              <div className="row-actions">
                {r.status === 'TERISI' && <button type="button" className="btn btn-primary btn-sm" onClick={() => openReview(r)}><ClipboardCheck size={15} /> Periksa</button>}
                <DeleteButton url={`/api/users/hse-requests/${r.request.id}`} title="Hapus isian" message={`Hapus isian ${r.name}? Data karyawannya tidak berubah.`} success="Isian dihapus." />
              </div>
            ) },
          ]}
        />
      </div>

      <Modal open={Boolean(share)} onClose={() => setShare(null)} title={share?.title ?? ''} subtitle={share?.subtitle}>
        {share && (
          <div className="stack">
            {share.once && <div className="notice">Kata sandi hanya ditampilkan sekali ini. Kalau hilang, pakai Reset kata sandi di menu Pengguna.</div>}
            <textarea className="form-input" rows={9} readOnly value={share.message} aria-label="Pesan untuk dikirim" onFocus={(e) => e.target.select()} />
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              <a className="btn btn-primary" href={waLink(share.phone, share.message)} target="_blank" rel="noreferrer"><MessageCircle size={16} /> {share.phone ? 'Kirim lewat WhatsApp' : 'Pilih grup WhatsApp'}</a>
              <button type="button" className="btn btn-outline" onClick={copy}><Copy size={16} /> {share.copied ? 'Tersalin' : 'Salin pesan'}</button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={Boolean(review)} onClose={() => setReview(null)} title={review?.name ?? ''} subtitle={review && `${review.position} · ${review.site}`} size="modal-lg">
        {review && (
          <div className="stack">
            {review.warnings.map((w) => <div key={w} className="notice" role="alert">{w}</div>)}
            <div className="form-group">
              <span className="form-label">Data karyawan</span>
              {person ? (
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
                  <span><strong>{person.name}</strong> <span className="muted">{[person.position, person.site].filter(Boolean).join(' · ')}</span></span>
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => setPerson(null)}>Pilih yang lain</button>
                </div>
              ) : (
                <>
                  <PersonnelPicker value="" onChange={(id, p) => setPerson({ id, name: p.name, position: p.position, site: p.currentSite?.name })} />
                  <div className="form-hint">Pilih karyawan yang dimaksud. Kalau belum ada, tambahkan dulu di <Link href="/personnel">menu Karyawan</Link>.</div>
                </>
              )}
            </div>
            <dl className="detail-grid">
              {[
                ['Email login', review.email], ['No WhatsApp', review.phoneWa], ['NIK', review.nikMasked], ['Tanggal lahir', formatDate(review.birthDate)], ['Pendidikan', review.education],
                ['Kontak darurat', [review.emergencyName, review.emergencyRelation, review.emergencyPhone].filter(Boolean).join(', ')], ['Alamat KTP', review.ktpAddress],
                ['Ukuran baju', review.shirtSize],
              ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
            </dl>
            <div className="form-group">
              <label className="form-label" htmlFor="hse-note">Catatan bila dikembalikan</label>
              <input id="hse-note" className="form-input" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder="mis. Alamat kirim belum lengkap" />
            </div>
            <div className="modal-footer" style={{ padding: '16px 0 0' }}>
              <button type="button" className="btn btn-outline" disabled={busy} onClick={() => decide('KEMBALIKAN')}>Kembalikan</button>
              <button type="button" className="btn btn-primary" disabled={busy || !person} onClick={() => decide('SETUJUI')}>{busy ? 'Menyimpan…' : 'Setujui & aktifkan akun'}</button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
