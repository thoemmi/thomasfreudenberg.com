import { githubClient, isRecord, ownerPattern, repositoryPattern, shaPattern, tokenPattern, uuidPattern } from './github-client.ts';

const unavailable = () => new Error('GitHub branch creation unavailable');

interface BranchSettings {
  owner: string;
  repository: string;
  baseBranch: string;
  token: string;
  submissionId?: string;
}

export async function createCommentBranch({ owner, repository, baseBranch, token, submissionId }: BranchSettings): Promise<string> {
  try {
    if (typeof owner !== 'string' || !ownerPattern.test(owner) ||
        typeof repository !== 'string' || !repositoryPattern.test(repository) ||
        typeof baseBranch !== 'string' || !repositoryPattern.test(baseBranch) ||
        typeof token !== 'string' || !tokenPattern.test(token) ||
        (submissionId !== undefined && (typeof submissionId !== 'string' || !uuidPattern.test(submissionId)))) throw unavailable();

    const github = githubClient(token);
    const response = await github.rest.git.getRef({ owner, repo: repository, ref: `heads/${baseBranch}` });
    const base: unknown = response.data;
    if (!isRecord(base) || base.ref !== `refs/heads/${baseBranch}` || !isRecord(base.object) ||
        base.object.type !== 'commit' || typeof base.object.sha !== 'string' || !shaPattern.test(base.object.sha)) throw unavailable();

    const sha = base.object.sha;
    const branch = `comments/${submissionId ?? crypto.randomUUID()}`;
    const ref = `refs/heads/${branch}`;
    const createdResponse = await github.rest.git.createRef({ owner, repo: repository, ref, sha });
    const created: unknown = createdResponse.data;
    if (!isRecord(created) || created.ref !== ref || !isRecord(created.object) ||
        created.object.type !== 'commit' || created.object.sha !== sha) throw unavailable();
    return branch;
  } catch {
    // A timed-out POST may already have created a branch; never retry here.
    throw unavailable();
  }
}
