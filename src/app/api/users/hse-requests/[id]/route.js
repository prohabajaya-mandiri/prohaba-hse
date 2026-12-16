import { api, json, params } from '@/lib/http';
import { decideHseRequest, deleteHseRequest, getHseRequest } from '@/lib/services/hse-accounts';
export const GET = api(async (request, context) => getHseRequest((await params(context)).id));
export const POST = api(async (request, context, user) => decideHseRequest(user, (await params(context)).id, await json(request)));
export const DELETE = api(async (request, context, user) => deleteHseRequest(user, (await params(context)).id));
