import { auth } from '@/auth';
import { canAccess, isSameOriginMutation, menuClosed } from './access';

export async function authorizeApi(request) {
  const session = await auth();
  if (!session?.user) return { error: Response.json({ error: 'Unauthorized' }, { status: 401 }) };
  if (!canAccess(session.user.role, new URL(request.url).pathname, request.method) || !isSameOriginMutation(request)) {
    return { error: Response.json({ error: 'Forbidden' }, { status: 403 }) };
  }
  if (menuClosed(session.user, new URL(request.url).pathname, request.method)) {
    return { error: Response.json({ error: 'Menu ini sedang dinonaktifkan oleh HO HSE.' }, { status: 403 }) };
  }
  return { session };
}
