'use client';

import { useState } from 'react';
import Image from 'next/image';
import { CheckCircle2, Send } from 'lucide-react';
import { SHIRT_SIZES } from '@/lib/domain/hse-account';
import { nikInfo } from '@/lib/domain/personnel';
import { EDUCATION_LEVELS } from '@/lib/domain/registration';

const EMPTY = {
  siteId: '', name: '', position: '', email: '', phoneWa: '', nik: '', birthDate: '', education: '', ktpAddress: '',
  emergencyName: '', emergencyRelation: '', emergencyPhone: '',
  shirtSize: '', consent: false,
};

export default function DataHseClient({ sites }) {
  const [done, setDone] = useState(null);
  return (
    <main className="login-page">
      <div className="login-card register-card">
        <div className="login-logo">
          <Image src="/brand/prohaba-hse-logo.png" alt="Prohaba Jaya Mandiri — Utamakan Keselamatan dan Kesehatan Kerja" width={206} height={96} priority />
        </div>
        {done ? (
          <>
            <h1 className="login-title">Data terkirim</h1>
            <div className="alert alert-success" role="status" style={{ display: 'flex', gap: 10, marginTop: 20 }}>
              <CheckCircle2 size={20} aria-hidden style={{ flexShrink: 0 }} />
              <div>
                <strong>Terima kasih, {done.name}.</strong>
                <div>HO HSE akan memeriksa data Anda dan memberi kabar lewat WhatsApp. Email login Anda {done.email}, kata sandinya dikirim setelah disetujui.</div>
              </div>
            </div>
          </>
        ) : <HseForm sites={sites} onDone={(r) => { setDone(r); window.scrollTo({ top: 0 }); }} />}
        <p className="login-foot">© {new Date().getFullYear()} PT. Prohaba Jaya Mandiri</p>
      </div>
    </main>
  );
}

function HseForm({ sites, onDone }) {
  const [v, setV] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (k) => (e) => setV((s) => ({ ...s, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  const onNik = (e) => {
    const nik = e.target.value.replace(/\D/g, '').slice(0, 16);
    setV((s) => ({ ...s, nik, birthDate: s.birthDate || (nikInfo(nik)?.birthDate ?? '') }));
  };


  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await fetch('/api/public/hse-data', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(v) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Data gagal dikirim. Silakan coba lagi.');
      onDone(data);
    } catch (err) {
      fail(err.message);
    } finally {
      setBusy(false);
    }
  };
  const fail = (message) => {
    setError(message);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const input = (name, label, props = {}) => (
    <div className="form-group">
      <label className={`form-label ${props.required === false ? '' : 'required'}`} htmlFor={'u-' + name}>{label}</label>
      <input id={'u-' + name} className="form-input" value={v[name]} onChange={set(name)} required maxLength={120} {...props} />
    </div>
  );
  const select = (name, label, options) => (
    <div className="form-group">
      <label className="form-label required" htmlFor={'u-' + name}>{label}</label>
      <select id={'u-' + name} className="form-select" value={v[name]} onChange={set(name)} required>
        <option value="">— Pilih —</option>
        {options.map((o) => (Array.isArray(o) ? <option key={o[0]} value={o[0]}>{o[1]}</option> : <option key={o} value={o}>{o}</option>))}
      </select>
    </div>
  );

  return (
    <>
      <h1 className="login-title">Data HSE</h1>
      <p className="login-desc">Untuk HSE site: data diri dan akun E‑HSE.</p>
      {error && <div role="alert" className="alert alert-danger" style={{ marginBottom: 18 }}>{error}</div>}
      <form onSubmit={submit} className="login-form">
        <div className="section-title" style={{ marginBottom: 0 }}>1. Data diri</div>
        {select('siteId', 'Site', sites.map((s) => [s.id, s.name]))}
        {input('name', 'Nama lengkap sesuai KTP', { autoComplete: 'name' })}
        {input('position', 'Jabatan', { maxLength: 100, placeholder: 'mis. Safety Officer' })}
        {input('phoneWa', 'No WhatsApp', { type: 'tel', inputMode: 'tel', maxLength: 30, autoComplete: 'tel' })}
        {input('nik', 'NIK', { onChange: onNik, inputMode: 'numeric', pattern: '\\d{16}', title: 'NIK 16 digit angka', placeholder: '16 digit' })}
        {input('birthDate', 'Tanggal lahir', { type: 'date' })}
        {select('education', 'Pendidikan terakhir', EDUCATION_LEVELS)}
        {select('shirtSize', 'Ukuran baju', SHIRT_SIZES)}
        <div className="form-group">
          <label className="form-label required" htmlFor="u-ktp">Alamat sesuai KTP</label>
          <textarea id="u-ktp" className="form-input" rows={3} value={v.ktpAddress} onChange={set('ktpAddress')} required maxLength={500} />
        </div>
        {input('emergencyName', 'Nama kontak darurat (keluarga)')}
        {input('emergencyRelation', 'Hubungan kontak darurat', { required: false, maxLength: 60, placeholder: 'Istri, Ayah, …' })}
        {input('emergencyPhone', 'No HP kontak darurat', { type: 'tel', inputMode: 'tel', maxLength: 30 })}

        <div className="section-title" style={{ marginBottom: 0 }}>2. Akun login E-HSE</div>
        {input('email', 'Email aktif', { type: 'email', maxLength: 254, autoComplete: 'email' })}
        <div className="form-hint">Kata sandi dikirim lewat WhatsApp setelah data disetujui HO HSE.</div>

        <label className="check-row">
          <input type="checkbox" checked={v.consent} onChange={set('consent')} required />
          <span>Data di atas benar dan saya setuju data ini dipakai PT Prohaba Jaya Mandiri untuk kepegawaian, akun E-HSE, dan pemesanan baju.</span>
        </label>
        <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
          {busy ? <><span className="spinner" aria-hidden /> Mengirim…</> : <><Send size={16} aria-hidden /> Kirim data</>}
        </button>
      </form>
    </>
  );
}
