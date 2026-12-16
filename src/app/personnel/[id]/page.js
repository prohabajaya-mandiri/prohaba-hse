import AppLayout from '@/components/AppLayout';
import { canCorrectPlacement, canSetEmployment, canWrite } from '@/lib/access';
import { requirePage, scopedSites } from '@/lib/page';
import { getPersonnel } from '@/lib/services/personnel';
import { personWorkforce } from '@/lib/services/permit-monitor';
import { redirect } from 'next/navigation';
import PersonnelDetail from './PersonnelDetail';

export const metadata = { title: 'Detail Personel' };

export default async function PersonnelDetailPage({ params, searchParams }) {
  const user = await requirePage('/personnel');
  const { id } = await params;
  let person;
  try {
    person = await getPersonnel(user, id);
  } catch {
    redirect('/personnel');
  }
  const [sites, flow] = await Promise.all([scopedSites(user), personWorkforce(user, id)]);
  // Kembali ke daftar asal beserta filternya; dari menu lain, ke daftar tempat orang ini berada.
  const { dari } = await searchParams;
  const list = flow ? (flow.isFormer ? 'tab=arsip' : flow.group === 'CALON' ? 'tab=calon' : person.category === 'STAFF' ? 'tab=staff' : 'tab=manpower') : '';
  const back = `/personnel?${new URLSearchParams(typeof dari === 'string' ? dari : `siteId=${person.currentSiteId ?? ''}${list && '&' + list}`)}`;
  return (
    <AppLayout title={person.name} subtitle={`${person.nip ? `NIP ${person.nip} · ` : ''}${person.position} · ${person.currentSite?.code ?? '-'}`} user={user}>
      <PersonnelDetail person={person} flow={flow} back={back} sites={sites} canEdit={canWrite(user.role, 'personnel')} canEmployment={canSetEmployment(user)} canRequestMutation={canWrite(user.role, 'placements')} canCorrectPlacement={canCorrectPlacement(user)} />
    </AppLayout>
  );
}
