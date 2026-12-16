import { clientIp, json, publicApi } from '@/lib/http';
import { submitHseForm } from '@/lib/services/hse-accounts';

// Formulir umum data & akun HSE (tanpa login). Akun baru aktif setelah disetujui HO HSE.
export const POST = publicApi(async (request) => submitHseForm(await json(request), { ip: clientIp(request) }));
