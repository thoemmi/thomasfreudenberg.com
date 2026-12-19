import * as cloudflare from '@pulumi/cloudflare';
import * as pulumi from '@pulumi/pulumi';

interface WorkerSettings {
  accountId: string;
  zoneId: string;
  service: string;
  provider: cloudflare.Provider;
}

const maxItems = 1000;

export async function websiteDomains({ accountId, zoneId, provider }: WorkerSettings) {
  const { results } = await cloudflare.getWorkersCustomDomains({ accountId, zoneId, maxItems }, { provider });
  if (results.length >= maxItems) throw new pulumi.RunError('Incomplete Custom Domain inventory.');
  return results;
}

export async function requireProductionWorker({ accountId, service, provider }: WorkerSettings) {
  const { results } = await cloudflare.getWorkersScripts({ accountId, maxItems }, { provider });
  if (results.length >= maxItems || results.filter(s => s.id === service && s.hasAssets).length !== 1) {
    throw new pulumi.RunError(`Expected the deployed production Worker ${service} with assets before switching DNS.`);
  }
}

export function declareWebsiteWorkerDomain(
  { accountId, zoneId, service, provider }: WorkerSettings,
  host: 'www' | 'apex', hostname: string, protect: boolean
) {
  return new cloudflare.WorkersCustomDomain(`website-${host}-domain`, {
    accountId,
    zoneId,
    hostname,
    service,
    enabled: true,
    previewsEnabled: false
  }, { provider, protect });
}
