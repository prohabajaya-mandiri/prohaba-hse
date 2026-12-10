import { api } from '@/lib/http';
import { xlsxResponse } from '@/lib/files';
import { exportMonitor } from '@/lib/services/permit-monitor';
import { todayIso } from '@/lib/dates';
export const GET = api(async (request, context, user) => xlsxResponse(await exportMonitor(user), `Pantauan_Permit_Tabang_${todayIso()}.xlsx`));
