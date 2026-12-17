'use client';

import { useState } from 'react';
import { Copy, MessageCircle } from 'lucide-react';
import { Modal, useSubmit } from '@/components/ui';
import { useDialog } from '@/components/DialogProvider';
import { parseAccountList } from '@/lib/domain/hse-account';
import { waNumber } from '@/lib/domain/registration';

const waLink = (phone, message) => `https://wa.me/${waNumber(phone) ?? ''}?text=${encodeURIComponent(message)}`;

const messageFor = (r) => `Halo ${r.name}, akun E-HSE Anda sudah aktif.

Login di ${window.location.origin}/login
Email: ${r.email}
Kata sandi: ${r.password}

Kata sandi bisa diganti di menu Profil.`;

/** Tempel daftar nama, email, dan kata sandi, cek kecocokannya, lalu buat semua akun sekaligus. */
export default function HseAccountList({ open, onClose, rows }) {
  const { submit, busy } = useSubmit();
  const { showAlert, showConfirm } = useDialog();
  const [text, setText] = useState('');
  const [created, setCreated] = useState(null);
  const [sent, setSent] = useState([]);

  const { accounts, skipped } = parseAccountList(text, rows);
  const ready = accounts.filter((a) => !a.problem);

  const close = async () => {
    if (created && sent.length < created.length && !(await showConfirm('Kata sandi tidak bisa ditampilkan lagi setelah jendela ini ditutup. Tutup sekarang?', 'Belum semua dikirim'))) return;
    setText('');
    setCreated(null);
    setSent([]);
    onClose();
  };

  const create = async () => {
    const r = await submit('/api/users/hse-accounts', { body: { accounts: ready.map(({ personnelId, email, password }) => ({ personnelId, email, ...(password ? { password } : {}) })) } });
    if (r) setCreated(r.accounts);
  };

  const mark = (email) => setSent((s) => [...new Set([...s, email])]);
  const copy = async (account) => {
    try {
      await navigator.clipboard.writeText(messageFor(account));
      mark(account.email);
    } catch {
      await showAlert('Browser menolak akses salin. Pakai tombol WhatsApp.', 'Tidak bisa menyalin');
    }
  };

  return (
    <Modal open={open} onClose={close} size="modal-lg" title={created ? `${created.length} akun aktif` : 'Buat akun dari daftar'} subtitle={created ? 'Kirim ke masing-masing orang' : 'Satu baris untuk satu orang'}>
      {created ? (
        <div className="stack">
          <div className="notice">Kata sandi hanya ditampilkan di sini. Kalau hilang, pakai Reset kata sandi di menu Pengguna.</div>
          {created.map((a) => (
            <div key={a.email} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <div style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                <strong>{a.name}</strong>
                <div className="muted">{a.email}</div>
                <div className="muted">{a.phoneWa ? `WhatsApp ${a.phoneWa}` : 'Belum ada No WhatsApp, pilih kontaknya sendiri'}{sent.includes(a.email) && ' · Sudah dibuka/disalin'}</div>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <a className="btn btn-primary btn-sm" href={waLink(a.phoneWa, messageFor(a))} target="_blank" rel="noreferrer" onClick={() => mark(a.email)}><MessageCircle size={15} /> WhatsApp</a>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => copy(a)}><Copy size={15} /> Salin</button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="stack">
          <div className="form-group">
            <label className="form-label" htmlFor="hse-list">Nama, email, kata sandi</label>
            <textarea id="hse-list" className="form-input" rows={7} value={text} onChange={(e) => setText(e.target.value)} placeholder="1  Budi Contoh  budi.contoh@perusahaan.co.id  katasandi" autoComplete="off" spellCheck={false} />
            <div className="form-hint">Tempel dari Excel atau WhatsApp. Kata sandi minimal 10 karakter; kalau dikosongkan, aplikasi yang membuatkan.</div>
          </div>
          {accounts.map((a, i) => (
            <div key={i} style={{ overflowWrap: 'anywhere' }}>
              <strong>{a.name}</strong>{a.site && <span className="muted"> · {a.site}</span>}
              <div className="muted">{a.email}</div>
              <div className={a.problem ? 'text-red' : 'muted'}>{a.problem ?? (a.password ? 'Siap, kata sandi dari daftar' : 'Siap, kata sandi dibuatkan aplikasi')}</div>
            </div>
          ))}
          {skipped.length > 0 && <div className="notice">Dilewati karena tidak ada emailnya: {skipped.join('; ')}</div>}
          <div className="modal-footer" style={{ padding: '16px 0 0' }}>
            <button type="button" className="btn btn-outline" onClick={close}>Batal</button>
            <button type="button" className="btn btn-primary" disabled={busy || !ready.length} onClick={create}>{busy ? 'Membuat akun…' : `Buat ${ready.length} akun`}</button>
          </div>
        </div>
      )}
    </Modal>
  );
}
