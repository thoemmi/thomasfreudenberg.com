import { parseDocument } from 'yaml';
import type { CommentRecord } from './comment-storage.ts';
import { createCommentBranch } from './github-branch.ts';
import { prepareCommentFile } from './github-comment.ts';
import { commentPullRequestResult, createCommentPullRequest } from './github-pr.ts';
import { githubClient, isRecord, repositoryPattern, shaPattern } from './github-client.ts';

interface SubmissionSettings {
  owner: string;
  repository: string;
  baseBranch: string;
  token: string;
  slug: string;
  comment: CommentRecord;
}

const unavailable = () => new Error('GitHub comment submission unavailable');

// User-initiated retries reuse GitHub's existing artifacts, not a Worker-local lock.
// Mutations are never automatically retried after an uncertain result.
export async function submitComment(settings: SubmissionSettings): Promise<{ number: number; url: string }> {
  try {
    const { owner, repository, baseBranch, token, comment } = settings;
    if (typeof baseBranch !== 'string' || !repositoryPattern.test(baseBranch)) throw unavailable();

    const branch = `comments/${comment.id}`;
    const common = { ...settings, branch };
    const file = prepareCommentFile(common);
    const github = githubClient(token);

    async function readComment(sha: string): Promise<boolean> {
      let data: unknown;
      try {
        data = (await github.rest.repos.getContent({ owner, repo: repository, path: file.path, ref: sha })).data;
      } catch (error) {
        if (isRecord(error) && error.status === 404) return false;
        throw error;
      }
      if (!isRecord(data) || data.type !== 'file' || data.path !== file.path || data.name !== file.filename ||
          typeof data.sha !== 'string' || !shaPattern.test(data.sha) || data.encoding !== 'base64' || typeof data.content !== 'string') throw unavailable();
      const encoded = data.content.replace(/\n/g, '');
      const binary = atob(encoded);
      if (binary.length > 65536 || btoa(binary) !== encoded || data.size !== binary.length) throw unavailable();
      const yaml = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(Uint8Array.from(binary, char => char.charCodeAt(0)));
      const document = parseDocument(yaml);
      if (document.errors.length || document.warnings.length) throw unavailable();
      const stored: unknown = document.toJS({ maxAliasCount: 0 });
      if (!isRecord(stored) || Object.keys(stored).length !== 6 ||
          (stored.id ?? stored._id) !== comment.id ||
          typeof stored.date !== 'string' || new Date(stored.date).toISOString() !== stored.date ||
          (['message', 'name', 'email', 'url'] as const).some(key => stored[key] !== comment[key])) throw unavailable();
      return true;
    }

    // Include closed/merged PRs: a retry must not reopen a moderated comment.
    const listed: unknown = (await github.rest.pulls.list({
      owner, repo: repository, state: 'all', head: `${owner}:${branch}`, base: baseBranch, per_page: 2
    })).data;
    if (!Array.isArray(listed) || listed.length > 1) throw unavailable();
    if (listed.length === 1) {
      const existing: unknown = listed[0];
      if (!isRecord(existing) || !isRecord(existing.head) || typeof existing.head.sha !== 'string' || !shaPattern.test(existing.head.sha)) throw unavailable();
      const result = commentPullRequestResult(existing, { ...common, expectedHeadSha: existing.head.sha }, true);
      if (!await readComment(existing.head.sha)) throw unavailable();
      return result;
    }

    let branchSha: string | undefined;
    try {
      const reference: unknown = (await github.rest.git.getRef({ owner, repo: repository, ref: `heads/${branch}` })).data;
      if (!isRecord(reference) || reference.ref !== `refs/heads/${branch}` || !isRecord(reference.object) ||
          reference.object.type !== 'commit' || typeof reference.object.sha !== 'string' || !shaPattern.test(reference.object.sha)) throw unavailable();
      branchSha = reference.object.sha;
    } catch (error) {
      if (!isRecord(error) || error.status !== 404) throw error;
    }

    let stored = false;
    if (branchSha) {
      stored = await readComment(branchSha);
      if (!stored) {
        // Resume a branch-only write only if it contains no changes; never add a
        // second comment/slug to an ID whose earlier payload differs.
        const comparison: unknown = (await github.rest.repos.compareCommits({ owner, repo: repository, base: baseBranch, head: branchSha })).data;
        if (!isRecord(comparison) || (comparison.status !== 'identical' && comparison.status !== 'behind') ||
            comparison.ahead_by !== 0 || comparison.total_commits !== 0 ||
            !Array.isArray(comparison.files) || comparison.files.length !== 0) throw unavailable();
      }
    } else {
      await createCommentBranch({ owner, repository, baseBranch, token, submissionId: comment.id });
    }
    const expectedHeadSha = stored ? branchSha! : (await file.upload()).commitSha;
    return await createCommentPullRequest({ ...common, expectedHeadSha });
  } catch {
    throw unavailable();
  }
}
