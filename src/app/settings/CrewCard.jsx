'use client';

import { Edit, Plus, Trash2 } from 'lucide-react';
import { Card, DataTable, useSubmit } from '@/components/ui';
import { useDialog } from '@/components/DialogProvider';

const URL = '/api/personnel/monitor/crews';

/** Pilihan dropdown "Mandor / jenis harian" di Master Data Karyawan Tabang. */
export default function CrewCard({ crews, canEdit }) {
  const { submit, busy } = useSubmit();
  const { showConfirm, showPrompt } = useDialog();
  const add = async () => {
    const name = (await showPrompt('Nama mandor atau jenis harian', 'Tambah pilihan'))?.trim();
    if (name) await submit(URL, { body: { name } });
  };
  const rename = async (c) => {
    const to = (await showPrompt(`Nama baru untuk ${c.name}. ${c.count} orang yang memakainya ikut berubah. Bila nama itu sudah ada, keduanya digabung.`, 'Ganti nama', c.name))?.trim();
    if (to && to !== c.name) await submit(URL, { method: 'PATCH', body: { from: c.name, to } });
  };
  const remove = async (c) => {
    if (await showConfirm(`Hapus ${c.name} dari pilihan?`, 'Hapus pilihan')) await submit(URL, { method: 'DELETE', body: { name: c.name } });
  };
  return (
    <Card title="Mandor / jenis harian (Tabang)" padding={0} actions={canEdit && <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={add}><Plus size={15} /> Tambah</button>}>
      <DataTable rows={crews} rowKey={(c) => c.name} empty="Belum ada pilihan." columns={[
        { key: 'name', label: 'Pilihan' },
        { key: 'count', label: 'Dipakai', render: (c) => `${c.count} orang` },
        ...(canEdit ? [{ key: 'act', label: '', render: (c) => (
          <div className="row-actions">
            <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => rename(c)}><Edit size={14} /> Ganti nama</button>
            <button type="button" className="btn btn-ghost btn-sm" disabled={busy || c.count > 0} title={c.count ? 'Masih dipakai, jadi belum bisa dihapus' : undefined} onClick={() => remove(c)}><Trash2 size={14} /> Hapus</button>
          </div>
        ) }] : []),
      ]} />
    </Card>
  );
}
