import { api, json } from '@/lib/http';
import { saveLinks } from '@/lib/services/monitor-links';

export const PUT = api(async (request, context, user) => saveLinks(user, await json(request)));
