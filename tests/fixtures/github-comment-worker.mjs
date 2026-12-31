import { prepareCommentFile } from '../../worker/github-comment.ts';

// Only the isolated local test harness loads this entry point.
export default {
  async fetch(request) {
    const { settings } = await request.json();
    const originalFetch = globalThis.fetch;
    const requestOptions = [];
    globalThis.fetch = (url, init) => {
      requestOptions.push({ redirect: init.redirect, signal: init.signal instanceof AbortSignal });
      return originalFetch(url, init);
    };
    try {
      return Response.json({ value: await prepareCommentFile(settings).upload(), requestOptions });
    } catch (error) {
      return Response.json({ error: String(error.message), requestOptions }, { status: 503 });
    } finally {
      globalThis.fetch = originalFetch;
    }
  }
};
