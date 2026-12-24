import MarkdownIt from 'markdown-it';
import { avatarRequest } from './avatar-proxy.ts';
import { normalizeComment, prepareComment, serializeComment, type CommentRecord, type NormalizedComment } from './comment-storage.ts';
import { createInstallationToken } from './github-auth.ts';
import { isRecord, ownerPattern, repositoryPattern } from './github-client.ts';
import { submitComment } from './github-submission.ts';
import { logFailure, type Operation, type Reason } from './logging.ts';

const markdown = new MarkdownIt({ html: true, linkify: true });
// Parse even unsafe destinations so they are rejected instead of treated as text.
markdown.validateLink = () => true;

function validMessage(message: string): boolean {
  let links = 0;
  for (const block of markdown.parse(message, {})) {
    if (block.type === 'html_block') return false;
    for (const token of block.children || []) {
      if (token.type === 'html_inline' || token.type === 'image') return false;
      // Kramdown supports attribute lists that can inject HTML attributes.
      if (token.type === 'text' && /\{:\s*[:.#\w]/.test(token.content)) return false;
      if (token.type === 'link_open') {
        if (++links > 5) return false;
        try {
          const url = new URL(String(token.attrGet('href')), 'https://example.invalid/');
          if (!['http:', 'https:', 'mailto:'].includes(url.protocol)) return false;
        } catch {
          return false;
        }
      }
    }
  }
  return true;
}

const apiHeaders = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff'
};

function response(status: number, error: string, method?: string): Response {
  return new Response(method === 'HEAD' ? null : JSON.stringify({ error }), {
    status,
    headers: {
      ...apiHeaders,
      ...(status === 405 ? { 'Allow': 'POST' } : {})
    }
  });
}

function validInput(input: Record<keyof NormalizedComment, unknown>): input is NormalizedComment {
  return Object.values(input).every(value => typeof value === 'string' && value.isWellFormed());
}

function commentRateLimitKey(request: Request): string | null {
  // Cloudflare supplies this header. Never fall back to client-supplied forwarding headers.
  const ip = request.headers.get('CF-Connecting-IP');
  if (!ip || ip.length > 45 || !/^[0-9a-f:.]+$/i.test(ip)) return null;
  if (ip.includes(':')) {
    try { return `comments:${new URL(`http://[${ip}]/`).hostname}`; }
    catch { return null; }
  }
  const octets = ip.split('.');
  if (octets.length !== 4 || octets.some(part => !/^\d{1,3}$/.test(part) || Number(part) > 255)) return null;
  return `comments:${octets.map(Number).join('.')}`;
}

function unavailable(operation: Operation, reason: Reason = 'unavailable', upstreamStatus?: number): Response {
  logFailure(operation, reason, upstreamStatus);
  if (operation === 'comments.slugs' || (operation === 'turnstile.verify' && reason !== 'configuration')) {
    return response(503, 'Verification unavailable');
  }
  if (operation === 'comments.prepare') return response(503, 'Comment preparation unavailable');
  return response(503, 'Comment submission unavailable');
}

async function commentRequest(request: Request, env: Cloudflare.Env): Promise<Response> {
  if (request.method !== 'POST') return response(405, 'Method not allowed', request.method);
  const requestUrl = new URL(request.url);
  if (request.headers.get('Origin') !== requestUrl.origin) return response(403, 'Invalid origin');
  if (!/^application\/json(?:\s*;\s*charset\s*=\s*(?:utf-8|"utf-8")\s*)?$/i.test(request.headers.get('Content-Type') || '')) {
    return response(415, 'Unsupported content type');
  }

  let payload: unknown;
  try {
    const reader = request.body?.getReader();
    if (!reader) return response(400, 'Invalid request');
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 65536) {
        await reader.cancel();
        return response(413, 'Request too large');
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    payload = JSON.parse(new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(bytes));
  } catch {
    return response(400, 'Invalid request');
  }

  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return response(400, 'Invalid request');
  const fields = payload as Record<string, unknown>;
  const allowed = new Set(['slug', 'name', 'message', 'email', 'url', 'turnstileToken', 'submissionId']);
  if (Object.keys(payload).some(key => !allowed.has(key))) return response(400, 'Invalid request');
  if (typeof fields.submissionId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}(?![\s\S])/.test(fields.submissionId)) {
    return response(400, 'Invalid request');
  }
  const raw = { slug: fields.slug, name: fields.name, message: fields.message, email: fields.email === undefined ? '' : fields.email, url: fields.url === undefined ? '' : fields.url };
  if (!validInput(raw)) return response(400, 'Invalid request');
  const normalized = normalizeComment(raw);
  const { slug, name, message, email, url } = normalized;
  if (typeof slug !== 'string' || slug.length > 200 || !/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(slug) ||
      typeof name !== 'string' || !name.trim() || name.length > 80 ||
      typeof message !== 'string' || !message.trim() || message.length > 10000 ||
      typeof email !== 'string' || email.length > 254 ||
      typeof url !== 'string' || url.length > 2048 ||
      /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(name + message + email + url)) {
    return response(400, 'Invalid request');
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return response(400, 'Invalid request');
  if (!validMessage(message)) return response(400, 'Invalid request');
  if (url) {
    try {
      const parsed = new URL(url);
      if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.hostname || parsed.username || parsed.password || /\s/.test(url)) {
        return response(400, 'Invalid request');
      }
      if (parsed.href.length > 2048) return response(400, 'Invalid request');
      normalized.url = parsed.href;
    } catch {
      return response(400, 'Invalid request');
    }
  }

  const token = fields.turnstileToken;
  if (typeof token !== 'string' || !token || token.length > 2048) return response(400, 'Verification failed');
  if (!env.TURNSTILE_SECRET_KEY || !env.TURNSTILE_HOSTNAME) return unavailable('turnstile.verify', 'configuration');
  if (requestUrl.hostname !== env.TURNSTILE_HOSTNAME) return response(400, 'Verification failed');

  try {
    const slugsResponse = await env.ASSETS.fetch(new Request(new URL('/assets/comment-slugs.json', request.url)));
    if (!slugsResponse.ok) return unavailable('comments.slugs', 'http', slugsResponse.status);
    const slugs: unknown = await slugsResponse.json();
    if (!Array.isArray(slugs) || !slugs.every(value => typeof value === 'string')) return unavailable('comments.slugs', 'invalid_response');
    if (!slugs.includes(slug)) return response(400, 'Invalid request');
  } catch {
    return unavailable('comments.slugs');
  }

  const rateKey = commentRateLimitKey(request);
  if (!rateKey || !env.COMMENT_RATE_LIMITER) return unavailable('comments.rateLimit', 'configuration');
  try {
    const result = await env.COMMENT_RATE_LIMITER.limit({ key: rateKey });
    if (!result || typeof result.success !== 'boolean') return unavailable('comments.rateLimit', 'invalid_response');
    if (!result.success) {
      return Response.json({ error: 'Too many submission attempts' }, {
        status: 429,
        headers: { ...apiHeaders, 'Retry-After': '60' }
      });
    }
  } catch {
    return unavailable('comments.rateLimit');
  }

  try {
    const verification = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret: env.TURNSTILE_SECRET_KEY, response: token }),
      signal: AbortSignal.timeout(5000)
    });
    if (!verification.ok) return unavailable('turnstile.verify', 'http', verification.status);
    const result: unknown = await verification.json();
    // A null JSON result was and remains an unavailable verification response.
    if (result === null) return unavailable('turnstile.verify', 'invalid_response');
    if (!isRecord(result) || result.success !== true || result.hostname !== env.TURNSTILE_HOSTNAME) {
      // Siteverify also reports service and configuration failures over HTTP 200.
      const codes = isRecord(result) && result['error-codes'];
      if (Array.isArray(codes)) {
        if (codes.includes('internal-error')) logFailure('turnstile.verify', 'unavailable');
        else if (codes.includes('invalid-input-secret') || codes.includes('missing-input-secret') || codes.includes('bad-request')) {
          logFailure('turnstile.verify', 'configuration');
        }
      }
      return response(400, 'Verification failed');
    }
  } catch {
    return unavailable('turnstile.verify');
  }

  let comment: CommentRecord;
  try {
    comment = await prepareComment(normalized, { id: fields.submissionId });
    serializeComment(comment);
  } catch {
    return unavailable('comments.prepare');
  }

  const { GITHUB_APP_CLIENT_ID: clientId, GITHUB_APP_PRIVATE_KEY: privateKey,
    GITHUB_APP_INSTALLATION_ID: installationId, GITHUB_OWNER: owner,
    GITHUB_REPOSITORY: repository, GITHUB_BASE_BRANCH: baseBranch } = env;
  if (!clientId || !privateKey || !installationId ||
      !owner || !ownerPattern.test(owner) || !repository || !repositoryPattern.test(repository) ||
      !baseBranch || !repositoryPattern.test(baseBranch)) return unavailable('github.authenticate', 'configuration');

  let githubToken: string;
  try {
    githubToken = await createInstallationToken({ clientId, privateKey, installationId, repository });
  } catch {
    return unavailable('github.authenticate');
  }
  try {
    // Repository and branch come only from trusted Worker configuration, never input.
    await submitComment({ owner, repository, baseBranch, token: githubToken, slug, comment });
    return Response.json({ submitted: true }, { status: 202, headers: apiHeaders });
  } catch {
    return unavailable('github.submit');
  }
}

export default {
  fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path === '/avatars' || path.startsWith('/avatars/')) return avatarRequest(request);
    if (path === '/api/comments') {
      return commentRequest(request, env);
    }
    return env.ASSETS.fetch(request);
  }
} satisfies ExportedHandler<Cloudflare.Env>;
