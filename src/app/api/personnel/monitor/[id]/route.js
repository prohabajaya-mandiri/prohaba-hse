import { api, json, params } from '@/lib/http';
import { updateMonitor, workforceAction } from '@/lib/services/permit-monitor';

export const PATCH = api(async (request, context, user) => updateMonitor(user, (await params(context)).id, await json(request)));
export const POST = api(async (request, context, user) => workforceAction(user, (await params(context)).id, await json(request)));
