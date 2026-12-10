import { api, json } from '@/lib/http';
import { saveDisabledMenus, saveShowAllMenus } from '@/lib/services/menus';
export const PUT = api(async (request, context, user) => saveDisabledMenus(user, await json(request)));
export const PATCH = api(async (request, context, user) => saveShowAllMenus(user, await json(request)));
