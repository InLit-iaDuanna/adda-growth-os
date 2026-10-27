/** Public customer ordering: the menu behind the store's QR code, placing an order, and its status. No session —
 * the store is named by its slug and an order is read back only with the token returned when it was placed. */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { JsonRepository, nowIso } from '../../../packages/db/src/repository';
import { customerOrderForToken, placeCustomerOrder, publicCustomerOrder, publicMenu } from '../../../packages/domain/src/customer-orders';
import { requireCondition } from '../../../packages/domain/src/validation';
import { allow } from './data-routes';

const ORDERS_PER_MINUTE = 6;
const reply = (res: ServerResponse, status: number, data: unknown) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(data)); };
const clientIp = (req: IncomingMessage) => String(req.headers['x-real-ip'] || req.socket.remoteAddress || 'unknown');

export async function handlePublicOrdering(req: IncomingMessage, res: ServerResponse, url: URL, repository: JsonRepository, readBody: () => Promise<Record<string, any>>): Promise<boolean> {
  const path = url.pathname, method = req.method || 'GET';
  if (!path.startsWith('/api/public/menu') && !path.startsWith('/api/public/orders')) return false;
  if (path === '/api/public/menu' && method === 'GET') {
    reply(res, 200, publicMenu(repository.snapshot(), url.searchParams.get('slug') || '', nowIso())); return true;
  }
  if (path === '/api/public/orders' && method === 'POST') {
    requireCondition(allow('order:' + clientIp(req), 1, ORDERS_PER_MINUTE), 'ordering_rate_limited', 429);
    const body = await readBody();
    const placed = await repository.mutate(state => placeCustomerOrder(state, String(body.slug || ''), body, nowIso()));
    reply(res, placed.created ? 201 : 200, { order: publicCustomerOrder(placed.order), token: placed.token }); return true;
  }
  const one = path.match(/^\/api\/public\/orders\/([^/]+)$/);
  if (one && method === 'GET') {
    const order = customerOrderForToken(repository.snapshot(), decodeURIComponent(one[1]), url.searchParams.get('token'));
    reply(res, 200, { order: publicCustomerOrder(order) }); return true;
  }
  requireCondition(false, 'not_found', 404);
  return true;
}
