import { xlsxResponse } from '@/lib/files';
import { integrationApi } from '@/lib/integration';
import { importTemplate } from '@/lib/services/personnel';

// ERP Center membaca berkas ini sendiri dengan judul kolom di baris pertama.
export const GET = integrationApi(async (request, context, user) => xlsxResponse(await importTemplate(user, { plain: true }), 'Template_Import_Karyawan_PJM.xlsx'));
