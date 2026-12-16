import { api } from '@/lib/http';
import { xlsxResponse } from '@/lib/files';
import { exportShirtSizes } from '@/lib/services/hse-accounts';
import { todayIso } from '@/lib/dates';
export const GET = api(async (request, context, user) => xlsxResponse(await exportShirtSizes(user), `Ukuran_Baju_HSE_${todayIso()}.xlsx`));
