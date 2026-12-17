import { api, json } from '@/lib/http';
import { createHseAccounts } from '@/lib/services/hse-accounts';
export const POST = api(async (request, context, user) => createHseAccounts(user, await json(request)));
