import { Octokit as Core } from '@octokit/core';
import { restEndpointMethods } from '@octokit/plugin-rest-endpoint-methods';

const silentLog = { debug() {}, info() {}, warn() {}, error() {} };
const Octokit = Core.plugin(restEndpointMethods);

// Octokit constructs the API calls; this transport keeps the Worker-specific
// redirect, timeout and response-size boundaries for every GitHub request.
const guardedFetch: typeof fetch = async (input, init) => {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
  if (url.origin !== 'https://api.github.com' || url.username || url.password) throw new Error('GitHub request unavailable');
  const headers = new Headers(init?.headers);
  headers.set('Accept', 'application/vnd.github+json');
  if (init?.method !== 'GET') headers.set('Content-Type', 'application/json');
  headers.set('User-Agent', 'thomasfreudenberg-com-comments');
  headers.set('X-GitHub-Api-Version', '2026-03-10');
  const authorization = headers.get('Authorization');
  if (authorization) headers.set('Authorization', authorization.replace(/^(?:bearer|token) /i, 'Bearer '));
  const response = await globalThis.fetch(input, { ...init, headers, redirect: 'manual', signal: AbortSignal.timeout(5000) });
  if (init?.method === 'GET' && response.status === 404) {
    await response.body?.cancel();
    // Let Octokit expose status 404 without retaining an upstream error body.
    return Response.json({ message: 'GitHub resource not found' }, { status: 404 });
  }
  const expected = init?.method === 'GET' ? 200 : 201;
  if (response.status !== expected || !response.body) throw new Error('GitHub request unavailable');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  // Contents JSON includes base64 plus metadata for a YAML file of up to 64 KiB.
  const limit = init?.method === 'GET' && /^\/repos\/[^/]+\/[^/]+\/contents\//.test(url.pathname) ? 131072 : 65536;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new Error('GitHub request unavailable');
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(bytes);
  JSON.parse(text);
  return new Response(text, { status: response.status, headers: { 'Content-Type': 'application/json' } });
};

export function githubClient(token?: string): InstanceType<typeof Octokit> {
  return new Octokit({ auth: token, userAgent: 'thomasfreudenberg-com-comments', log: silentLog, request: { fetch: guardedFetch } });
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export const safeEnd = '(?![\\s\\S])';
export const shaPattern = /^[0-9a-f]{40}(?![\s\S])/i;
export const ownerPattern = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?(?![\s\S])/;
export const repositoryPattern = /^(?!\.{1,2}(?![\s\S]))[A-Za-z0-9_.-]{1,100}(?![\s\S])/;
export const slugPattern = /^[A-Za-z0-9][A-Za-z0-9_-]{0,199}(?![\s\S])/;
export const tokenPattern = /^[\x21-\x7e]+(?![\s\S])/;
export const uuidText = '[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';
export const uuidPattern = new RegExp(`^${uuidText}${safeEnd}`);
export const commentBranchPattern = new RegExp(`^comments/${uuidText}${safeEnd}`);
