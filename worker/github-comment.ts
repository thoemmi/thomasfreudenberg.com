import { serializeComment, type CommentRecord } from './comment-storage.ts';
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

// Prepare and size-check the exact upload before creating a branch.
export function prepareCommentFile({ owner, repository, branch, token, slug, comment }: CommentFileSettings) {
  let bytes: Uint8Array;
  try {
    if (typeof owner !== 'string' || !ownerPattern.test(owner) ||
        typeof repository !== 'string' || !repositoryPattern.test(repository) ||
        typeof branch !== 'string' || !commentBranchPattern.test(branch) ||
        typeof token !== 'string' || !tokenPattern.test(token) ||
        typeof slug !== 'string' || !slugPattern.test(slug) ||
        !isRecord(comment) || typeof comment.id !== 'string' || !uuidPattern.test(comment.id) ||
        (['name', 'message', 'email', 'url', 'date'] as const).some(field => typeof comment[field] !== 'string' || !comment[field].isWellFormed()) ||
        new Date(comment.date).toISOString() !== comment.date) throw unavailable();
    bytes = new TextEncoder().encode(serializeComment(comment));
    if (bytes.byteLength > 65536) throw unavailable();
  } catch {
    throw unavailable();
  }

  const filename = `comment-${comment.id}.yml`;
  const path = `_data/comments/${slug}/${filename}`;

  async function upload() {
    try {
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

  return { filename, path, upload };
}
