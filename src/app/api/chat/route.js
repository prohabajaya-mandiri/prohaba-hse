import { api, formData } from '@/lib/http';
import { readChat, sendMessage } from '@/lib/services/chat';
export const GET = api(async (request, context, user) => {
  const q = new URL(request.url).searchParams;
  return readChat(user, { version: q.get('version'), visible: q.get('visible') === '1' });
});
export const POST = api(async (request, context, user) => sendMessage(user, await formData(request)));
