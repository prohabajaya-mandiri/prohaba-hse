import { api, json } from '@/lib/http';
import { commitSync, previewSync } from '@/lib/services/personnel-sync';
import { choice, object } from '@/lib/validation';

export const POST = api(async (request, context, user) => {
  const body = object(await json(request), ['mode', 'items', 'apply', 'version']);
  return choice(body.mode, ['preview', 'commit'], 'Mode') === 'preview' ? previewSync(user, body) : commitSync(user, body);
});
