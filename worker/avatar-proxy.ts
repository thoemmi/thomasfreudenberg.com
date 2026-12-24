import { logFailure, type Reason } from './logging.ts';

const cacheControl = 'public, max-age=86400';
const maxBytes = 256 * 1024;

function failure(status: number, message: string, method: string): Response {
  return new Response(method === 'HEAD' ? null : message, {
    status,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...(status === 405 ? { Allow: 'GET, HEAD' } : {})
    }
  });
}

export async function avatarRequest(request: Request): Promise<Response> {
  if (!['GET', 'HEAD'].includes(request.method)) return failure(405, 'Method not allowed', request.method);
  const url = new URL(request.url);
  const match = /^\/avatars\/(default|[0-9a-f]{32}|[0-9a-f]{64})$/.exec(url.pathname);
  if (!match) return failure(404, 'Avatar not found', request.method);
  if (url.search) return failure(400, 'Invalid avatar request', request.method);
  const key = new Request(url.origin + url.pathname);
  const head = (image: Response) => request.method === 'HEAD'
    ? new Response(null, { status: image.status, headers: image.headers }) : image;
  const unavailable = (reason: Reason = 'unavailable', status?: number) => {
    logFailure('gravatar.fetch', reason, status);
    return failure(502, 'Avatar unavailable', request.method);
  };

  // A cache miss or unavailable cache must not change the privacy boundary.
  try {
    const cached = await caches.default.match(key);
    if (cached) return head(cached);
  } catch { /* Caching is optional; the bounded server-side fetch still works. */ }

  try {
    const hash = match[1] === 'default' ? '' : match[1];
    const upstream = await fetch(`https://www.gravatar.com/avatar/${hash}?d=mm&s=80`, {
      // Never copy the incoming Request, headers, cookies or cf metadata.
      headers: {
        Accept: 'image/png, image/jpeg, image/gif, image/webp',
        'User-Agent': 'thomasfreudenberg-com-avatar-proxy',
        // Explicitly mask Cloudflare's visitor-IP forwarding headers as well.
        'CF-Connecting-IP': '0.0.0.0',
        'X-Real-IP': '0.0.0.0',
        'X-Forwarded-For': '0.0.0.0',
        'CF-Connecting-IPv6': '::'
      },
      redirect: 'manual',
      signal: AbortSignal.timeout(5000)
    });
    const type = (upstream.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
    if (upstream.status !== 200 || !['image/png', 'image/jpeg', 'image/gif', 'image/webp'].includes(type) ||
        Number(upstream.headers.get('Content-Length')) > maxBytes || !upstream.body) {
      await upstream.body?.cancel();
      return upstream.status === 200 ? unavailable('invalid_response') : unavailable('http', upstream.status);
    }

    const reader = upstream.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        return unavailable('invalid_response');
      }
      chunks.push(value);
    }
    if (!size) return unavailable('invalid_response');
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    const image = new Response(bytes, {
      headers: {
        'Content-Type': type,
        'Content-Length': String(size),
        'Cache-Control': cacheControl,
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
        'Referrer-Policy': 'no-referrer'
      }
    });
    // Rebuild the response rather than forwarding Set-Cookie, Location or other upstream headers.
    try { await caches.default.put(key, image.clone()); }
    catch { /* A cache write failure must not discard a successfully fetched image. */ }
    return head(image);
  } catch {
    return unavailable();
  }
}
