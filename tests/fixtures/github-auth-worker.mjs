import { createAppJwt, createInstallationToken } from '../../worker/github-auth.ts';

// This entry point is only loaded by the isolated local test harness.
export default {
  async fetch(request) {
    const { operation, settings } = await request.json();
    const originalFetch = globalThis.fetch;
    let requestOptions;
    globalThis.fetch = (url, init) => {
      // Observe before the harness's Node proxy normalizes fetch options.
      requestOptions = { redirect: init.redirect, signal: init.signal instanceof AbortSignal };
      return originalFetch(url, init);
    };
    try {
      const value = operation === 'jwt'
        ? await createAppJwt(settings)
        : await createInstallationToken(settings);
      return Response.json({ value, requestOptions });
    } catch (error) {
      return Response.json({ error: String(error.message) }, { status: 503 });
    } finally {
      globalThis.fetch = originalFetch;
    }
  }
};
