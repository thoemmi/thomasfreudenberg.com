export type Operation =
  | 'comments.slugs' | 'comments.rateLimit' | 'comments.prepare' | 'turnstile.verify'
  | 'github.authenticate' | 'github.submit' | 'gravatar.fetch';

export type Reason = 'configuration' | 'http' | 'invalid_response' | 'unavailable';

// Keep request data, exception messages and upstream response bodies out of the log.
export function logFailure(operation: Operation, reason: Reason, upstreamStatus?: number): void {
  console.error({ operation, reason, ...(upstreamStatus !== undefined ? { upstreamStatus } : {}) });
}
