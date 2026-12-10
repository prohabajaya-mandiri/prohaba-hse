import { api, json } from '@/lib/http';
import { commitMonitorImport, previewMonitorImport } from '@/lib/services/permit-monitor';
import { choice } from '@/lib/validation';

export const POST = api(async (request, context, user) => {
  const body = await json(request);
  return choice(body?.mode, ['preview', 'commit'], 'Mode') === 'preview' ? previewMonitorImport(user, body) : commitMonitorImport(user, body);
});
