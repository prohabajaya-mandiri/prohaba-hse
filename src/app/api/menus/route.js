import { api, json } from '@/lib/http';
import { saveDisabledMenus } from '@/lib/services/menus';
export const PUT = api(async (request, context, user) => saveDisabledMenus(user, await json(request)));
