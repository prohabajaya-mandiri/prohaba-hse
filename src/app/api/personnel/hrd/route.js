import { api, json } from '@/lib/http';
import { commitHrd, previewHrd } from '@/lib/services/hrd-import';
import { choice } from '@/lib/validation';

export const POST = api(async (request, context, user) => {
  const body = await json(request);
  return choice(body?.mode, ['preview', 'commit'], 'Mode') === 'preview' ? previewHrd(user, body) : commitHrd(user, body);
});
