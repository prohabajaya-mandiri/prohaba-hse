import { connection } from 'next/server';
import { hseFormSites } from '@/lib/services/hse-accounts';
import DataHseClient from './DataHseClient';

export const metadata = { title: 'Data HSE', robots: { index: false, follow: false } };

export default async function DataHsePage() {
  await connection();
  return <DataHseClient sites={await hseFormSites()} />;
}
