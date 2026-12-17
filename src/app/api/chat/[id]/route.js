import { api, params } from '@/lib/http';
import { deleteMessage } from '@/lib/services/chat';
export const DELETE = api(async (request, context, user) => deleteMessage(user, (await params(context)).id));
