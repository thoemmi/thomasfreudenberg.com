import { serializeComment } from './comment-storage.ts';
import type { CommentRecord } from './comment-storage.ts';
import { commentBranchPattern, githubClient, isRecord, ownerPattern, repositoryPattern, shaPattern, slugPattern, tokenPattern, uuidPattern } from './github-client.ts';

const unavailable = () => new Error('GitHub comment creation unavailable');

interface CommentFileSettings {
  owner: string;
  repository: string;
  branch: string;
  token: string;
  slug: string;
  comment: CommentRecord;
}

export interface CreatedCommentFile {
  path: string;
  commitSha: string;
}

export async function createCommentFile({ owner, repository, branch, token, slug, comment }: CommentFileSettings): Promise<CreatedCommentFile> {
  try {
    if (typeof owner !== 'string' || !ownerPattern.test(owner) ||
        typeof repository !== 'string' || !repositoryPattern.test(repository) ||
        typeof branch !== 'string' || !commentBranchPattern.test(branch) ||
        typeof token !== 'string' || !tokenPattern.test(token) ||
        typeof slug !== 'string' || !slugPattern.test(slug) ||
        !comment || typeof comment !== 'object' || typeof comment._id !== 'string' || !uuidPattern.test(comment._id) ||
        (['name', 'message', 'email', 'url', 'date'] as const).some(field => typeof comment[field] !== 'string' || !comment[field].isWellFormed())) throw unavailable();

    const filename = `comment-${comment._id}.yml`;
    const path = `_data/comments/${slug}/${filename}`;
    const bytes = new TextEncoder().encode(serializeComment(comment));
    if (bytes.byteLength > 65536) throw unavailable();
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    const response = await githubClient(token).rest.repos.createOrUpdateFileContents({
      owner, repo: repository, path, message: 'Add comment', content: btoa(binary), branch
    });
    const result: unknown = response.data;
    if (!isRecord(result) || !isRecord(result.content) || result.content.type !== 'file' ||
        result.content.name !== filename || result.content.path !== path || result.content.size !== bytes.byteLength ||
        typeof result.content.sha !== 'string' || !shaPattern.test(result.content.sha) ||
        !isRecord(result.commit) || typeof result.commit.sha !== 'string' || !shaPattern.test(result.commit.sha)) throw unavailable();
    return { path, commitSha: result.commit.sha };
  } catch {
    // A timed-out PUT may have succeeded; never retry or overwrite here.
    throw unavailable();
  }
}
