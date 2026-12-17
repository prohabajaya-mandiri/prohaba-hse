import { api } from '@/lib/http';
import { xlsxResponse } from '@/lib/files';
import { importTemplate } from '@/lib/services/personnel';
export const GET = api(async (request, context, user) => xlsxResponse(await importTemplate(user), 'Template_Import_Personel_EHSE.xlsx'));
