'use client';

import { useState } from 'react';
import { NAV_ITEMS } from '@/components/nav-items';
import { Card, useSubmit } from '@/components/ui';
import { canToggleMenu, moduleOf } from '@/lib/access';

const GROUPS = NAV_ITEMS
  .map((g) => ({ section: g.section, items: g.items.map((i) => ({ ...i, key: moduleOf(i.href) })).filter((i) => canToggleMenu(i.key)) }))
  .filter((g) => g.items.length);
const ALL = GROUPS.flatMap((g) => g.items.map((i) => i.key));

export default function MenusClient({ initial }) {
  const { submit, busy } = useSubmit();
  const [saved, setSaved] = useState(initial);
  const [disabled, setDisabled] = useState(initial);
  const changed = disabled.length !== saved.length || disabled.some((k) => !saved.includes(k));
  const toggle = (key) => setDisabled(disabled.includes(key) ? disabled.filter((k) => k !== key) : [...disabled, key]);

  const save = async () => {
    const r = await submit('/api/menus', { method: 'PUT', body: { disabled }, success: 'Pilihan menu sudah diterapkan untuk pengguna lain.' });
    if (r) setSaved(r.disabled);
  };

  return (
    <div className="stack">
      <div className="notice info">Centang menu yang boleh dilihat pengguna lain, lalu tekan Terapkan. Menu tanpa centang hilang dari sidebar mereka dan tidak dapat dibuka; datanya tetap tersimpan. Untuk Anda sendiri, pakai tombol &quot;Tampilkan semua menu&quot; di bagian bawah sidebar.</div>
      <div className="toolbar">
        <button type="button" className="btn btn-outline btn-sm" onClick={() => setDisabled([])}>Centang semua</button>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => setDisabled(ALL)}>Kosongkan semua</button>
        <div className="spacer" />
        <span className="muted">{ALL.length - disabled.length} dari {ALL.length} menu tampil{changed ? ' · belum diterapkan' : ''}</span>
        {changed && <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setDisabled(saved)}>Batal</button>}
        <button type="button" className="btn btn-primary" disabled={busy || !changed} onClick={save}>{busy ? 'Menerapkan…' : 'Terapkan'}</button>
      </div>
      <div className="grid-2">
        {GROUPS.map((g) => (
          <Card key={g.section} title={g.section} padding={8}>
            {g.items.map(({ key, label, icon: Icon }) => {
              const on = !disabled.includes(key);
              return (
                <label key={key} className="menu-toggle">
                  <input type="checkbox" checked={on} onChange={() => toggle(key)} />
                  <Icon size={19} aria-hidden />
                  <span className={on ? '' : 'muted'}>{label}</span>
                </label>
              );
            })}
          </Card>
        ))}
      </div>
    </div>
  );
}
