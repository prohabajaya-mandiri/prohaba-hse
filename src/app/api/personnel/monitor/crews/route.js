import { api, json } from '@/lib/http';
import { addCrew, removeCrew, renameCrew } from '@/lib/services/crews';

export const POST = api(async (request, context, user) => addCrew(user, await json(request)));
export const PATCH = api(async (request, context, user) => renameCrew(user, await json(request)));
export const DELETE = api(async (request, context, user) => removeCrew(user, await json(request)));
