import { nrpPrefix, usesNrp } from '../domain/nrp.js';
import { nextNumber } from '../sequence.js';

/** Beri NRP otomatis dan masukkan ke pantauan permit saat personel masuk site Tabang. NRP yang sudah ada tidak diganti; nomor terpakai dilewati. */
export async function assignNrp(tx, personnelId, site, arrival) {
  if (!usesNrp(site.code)) return null;
  const person = await tx.personnel.findUnique({ where: { id: personnelId }, select: { nrp: true, category: true, workStatus: true } });
  const group = person.workStatus === 'MCU' ? 'CALON' : person.category === 'STAFF' ? 'STAFF' : 'MANPOWER';
  await tx.permitMonitor.upsert({ where: { personnelId }, create: { personnelId, group }, update: {} });
  if (person.nrp) return person.nrp;
  const prefix = nrpPrefix(person.category, arrival);
  let nrp;
  do {
    const order = Number(await nextNumber(tx, 'nrp-' + prefix, '', 1)) - 1;
    nrp = prefix + String(order).padStart(2, '0');
  } while (await tx.personnel.findUnique({ where: { nrp }, select: { id: true } }));
  await tx.personnel.update({ where: { id: personnelId }, data: { nrp } });
  return nrp;
}
