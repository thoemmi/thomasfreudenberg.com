import { createAppAuth } from '@octokit/auth-app';
import { githubClient, isRecord, repositoryPattern, tokenPattern } from './github-client.ts';

const unavailable = () => new Error('GitHub App authentication unavailable');

interface AppSettings {
  clientId: string;
  privateKey: string;
}

interface InstallationSettings extends AppSettings {
  installationId: string;
  repository: string;
}

function appAuth({ clientId, privateKey }: AppSettings) {
  if (typeof clientId !== 'string' || !/^[A-Za-z0-9._-]{1,128}(?![\s\S])/.test(clientId) || typeof privateKey !== 'string') throw unavailable();
  const pem = privateKey.match(/^\s*-----BEGIN PRIVATE KEY-----([\s\S]+?)-----END PRIVATE KEY-----\s*$/);
  const encoded = pem?.[1]?.replace(/\s/g, '');
  if (!encoded || encoded.length > 16384 || !/^[A-Za-z0-9+/]+={0,2}(?![\s\S])/.test(encoded)) throw unavailable();
  return createAppAuth({ appId: clientId, privateKey });
}

export async function createAppJwt(settings: AppSettings): Promise<string> {
  try {
    return (await appAuth(settings)({ type: 'app' })).token;
  } catch {
    throw unavailable();
  }
}

export async function createInstallationToken(settings: InstallationSettings): Promise<string> {
  try {
    const { installationId, repository } = settings;
    if (typeof installationId !== 'string' || !/^[1-9][0-9]{0,19}(?![\s\S])/.test(installationId) ||
        !Number.isSafeInteger(Number(installationId)) || typeof repository !== 'string' || !repositoryPattern.test(repository)) throw unavailable();
    const jwt = (await appAuth(settings)({ type: 'app' })).token;
    const result = await githubClient(jwt).rest.apps.createInstallationAccessToken({
      installation_id: Number(installationId),
      repositories: [repository],
      permissions: { contents: 'write', pull_requests: 'write' }
    });
    const data: unknown = result.data;
    if (!isRecord(data) || typeof data.token !== 'string' || !tokenPattern.test(data.token) ||
        typeof data.expires_at !== 'string' || !Number.isFinite(Date.parse(data.expires_at)) || Date.parse(data.expires_at) <= Date.now()) throw unavailable();
    return data.token;
  } catch {
    throw unavailable();
  }
}
