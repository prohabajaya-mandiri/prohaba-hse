'use client';

import { useState } from 'react';
import Link from 'next/link';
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
    const r = await submit('/api/menus', { method: 'PUT', body: { disabled }, success: 'Pengaturan menu disimpan dan langsung berlaku.' });
    if (r) setSaved(r.disabled);
  };

  return (
    <div className="stack">
      <div className="notice info">Menu yang dimatikan hilang dari sidebar semua pengguna dan tidak dapat dibuka peran lain. Datanya tetap tersimpan. HO HSE masih bisa membukanya lewat tautan Buka di halaman ini.</div>
      <div className="toolbar">
        <button type="button" className="btn btn-outline btn-sm" onClick={() => setDisabled([])}>Aktifkan semua</button>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => setDisabled(ALL)}>Matikan semua</button>
        <div className="spacer" />
        <span className="muted">{ALL.length - disabled.length} dari {ALL.length} menu aktif</span>
        <button type="button" className="btn btn-primary" disabled={busy || !changed} onClick={save}>{busy ? 'Menyimpan…' : 'Simpan'}</button>
      </div>
      <div className="grid-2">
        {GROUPS.map((g) => (
          <Card key={g.section} title={g.section} padding={8}>
            {g.items.map(({ key, href, label, icon: Icon }) => {
              const on = !disabled.includes(key);
              return (
                <div key={key} className="menu-toggle">
                  <Icon size={19} aria-hidden />
                  <span className={on ? '' : 'muted'}>{label}</span>
                  {!on && <Link href={href} className="btn btn-ghost btn-sm" aria-label={`Buka ${label}`}>Buka</Link>}
                  <button type="button" role="switch" aria-checked={on} aria-label={label} className="switch" onClick={() => toggle(key)}><i /></button>
                </div>
              );
            })}
          </Card>
        ))}
      </div>
    </div>
  );
}
