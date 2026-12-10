import { api, json } from '@/lib/http';
import { createCandidate } from '@/lib/services/permit-monitor';

export const POST = api(async (request, context, user) => createCandidate(user, await json(request)));
