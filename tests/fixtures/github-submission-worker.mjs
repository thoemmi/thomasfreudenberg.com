import { submitComment } from '../../worker/github-submission.ts';

export default {
  async fetch(request) {
    try {
      return Response.json({ value: await submitComment(await request.json()) });
    } catch (error) {
      return Response.json({ error: String(error.message) }, { status: 503 });
    }
  }
};
