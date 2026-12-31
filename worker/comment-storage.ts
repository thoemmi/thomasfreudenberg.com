import { stringify } from 'yaml';

export interface CommentInput {
  slug: string;
  name: string;
  message: string;
  email?: string;
  url?: string;
}

export interface NormalizedComment {
  slug: string;
  name: string;
  message: string;
  email: string;
  url: string;
}

export interface CommentRecord {
  id: string;
  message: string;
  name: string;
  email: string;
  url: string;
  date: string;
}

export function normalizeComment({ slug, name, message, email = '', url = '' }: CommentInput): NormalizedComment {
  return {
    slug,
    name: name.trim().normalize('NFC'),
    message: message.replace(/\r\n?/g, '\n').normalize('NFC'),
    email: email.trim().toLowerCase(),
    url: url.trim()
  };
}

export async function prepareComment(input: NormalizedComment, { id = crypto.randomUUID(), date = new Date().toISOString() }: { id?: string; date?: string } = {}): Promise<CommentRecord> {
  const emailBytes = new TextEncoder().encode(input.email);
  const digest = input.email ? await crypto.subtle.digest('SHA-256', emailBytes) : null;
  const emailHash = digest ? Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('') : '';
  return {
    id,
    message: input.message,
    name: input.name,
    email: emailHash,
    url: input.url,
    date
  };
}

export function serializeComment(comment: CommentRecord): string {
  // Explicit field selection ensures a submitted address or token cannot be serialized.
  const { id, message, name, email, url, date } = comment;
  if (typeof email !== 'string' || (email && !/^[0-9a-f]{64}(?![\s\S])/.test(email))) throw new TypeError('Invalid email hash');
  return stringify({ id, message, name, email, url, date }, {
    defaultKeyType: 'PLAIN',
    defaultStringType: 'QUOTE_DOUBLE',
    lineWidth: 0
  })
    .replace(/\u0085/g, '\\u0085').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}
