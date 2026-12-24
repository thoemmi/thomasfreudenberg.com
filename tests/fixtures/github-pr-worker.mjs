import { createCommentPullRequest } from '../../worker/github-pr.ts';
import { prepareCommentFile } from '../../worker/github-comment.ts';

// Only the isolated local test harness loads this entry point.
export default {
  async fetch(request) {
    const { settings, operation } = await request.json();
    const originalFetch = globalThis.fetch;
    const requestOptions = [];
    globalThis.fetch = (url, init) => {
      requestOptions.push({ redirect: init.redirect, signal: init.signal instanceof AbortSignal });
      return originalFetch(url, init);
    };
    try {
      const stored = operation === 'store_then_pr' ? await prepareCommentFile(settings).upload() : null;
      const value = await createCommentPullRequest(stored ? { ...settings, expectedHeadSha: stored.commitSha } : settings);
      return Response.json({ value, requestOptions });
    } catch (error) {
      return Response.json({ error: String(error.message), requestOptions }, { status: 503 });
    } finally {
      globalThis.fetch = originalFetch;
    }
  }
};
