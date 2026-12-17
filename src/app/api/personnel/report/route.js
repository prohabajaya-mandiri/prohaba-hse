import { todayIso } from '@/lib/dates';
import { xlsxResponse } from '@/lib/files';
import { api } from '@/lib/http';
import { exportWorkbook } from '@/lib/services/personnel-sync';

export const GET = api(async (request, context, user) =>
  xlsxResponse(await exportWorkbook(user, Object.fromEntries(new URL(request.url).searchParams)), `Data_Karyawan_${todayIso()}.xlsx`));
