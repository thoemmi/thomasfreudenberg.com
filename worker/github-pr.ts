import { commentBranchPattern, githubClient, isRecord, ownerPattern, repositoryPattern, shaPattern, slugPattern, tokenPattern } from './github-client.ts';

const unavailable = () => new Error('GitHub pull request creation unavailable');

interface PullRequestSettings {
  owner: string;
  repository: string;
  branch: string;
  baseBranch: string;
  token: string;
  slug: string;
  expectedHeadSha: string;
}

export function commentPullRequestResult(result: unknown, { owner, repository, branch, baseBranch, expectedHeadSha }: PullRequestSettings, allowClosed = false): { number: number; url: string } {
  const fullName = `${owner}/${repository}`.toLowerCase();
  if (!isRecord(result) || typeof result.number !== 'number' || !Number.isSafeInteger(result.number) || result.number < 1 ||
      (result.state !== 'open' && !(allowClosed && result.state === 'closed')) ||
      !isRecord(result.head) || result.head.ref !== branch || !isRecord(result.base) || result.base.ref !== baseBranch ||
      typeof result.head.sha !== 'string' || !shaPattern.test(result.head.sha) || result.head.sha.toLowerCase() !== expectedHeadSha.toLowerCase() ||
      !isRecord(result.head.repo) || typeof result.head.repo.full_name !== 'string' || result.head.repo.full_name.toLowerCase() !== fullName ||
      !isRecord(result.base.repo) || typeof result.base.repo.full_name !== 'string' || result.base.repo.full_name.toLowerCase() !== fullName ||
      typeof result.html_url !== 'string') throw unavailable();
  const url = new URL(result.html_url);
  const parts = url.pathname.split('/');
  if (url.href !== result.html_url || url.origin !== 'https://github.com' || url.username || url.password || url.search || url.hash ||
      parts.length !== 5 || parts[1]?.toLowerCase() !== owner.toLowerCase() || parts[2]?.toLowerCase() !== repository.toLowerCase() ||
      parts[3] !== 'pull' || parts[4] !== String(result.number)) throw unavailable();
  return { number: result.number, url: url.href };
}

export async function createCommentPullRequest({ owner, repository, branch, baseBranch, token, slug, expectedHeadSha }: PullRequestSettings): Promise<{ number: number; url: string }> {
  try {
    if (typeof owner !== 'string' || !ownerPattern.test(owner) ||
        typeof repository !== 'string' || !repositoryPattern.test(repository) ||
        typeof baseBranch !== 'string' || !repositoryPattern.test(baseBranch) ||
        typeof branch !== 'string' || !commentBranchPattern.test(branch) ||
        typeof token !== 'string' || !tokenPattern.test(token) ||
        typeof slug !== 'string' || !slugPattern.test(slug) ||
        typeof expectedHeadSha !== 'string' || !shaPattern.test(expectedHeadSha)) throw unavailable();

    const response = await githubClient(token).rest.pulls.create({
      owner, repo: repository, title: `New comment: ${slug}`, head: branch, base: baseBranch,
      body: `A new comment was submitted for ${slug}.\n\nPlease review the comment before merging.`
    });
    return commentPullRequestResult(response.data, { owner, repository, branch, baseBranch, token, slug, expectedHeadSha });
  } catch {
    // The PR may already exist after a lost response; never retry here.
    throw unavailable();
  }
}
