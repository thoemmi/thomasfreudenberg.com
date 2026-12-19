import * as cloudflare from '@pulumi/cloudflare';
import * as pulumi from '@pulumi/pulumi';

// The legacy routes remain external. Check them during the migration, never adopt them.
export async function verifyLegacyRoutes(settings: {
  domainName: string;
  zoneId: string;
  provider: cloudflare.Provider;
}): Promise<void> {
  const { domainName, zoneId, provider } = settings;
  const maxItems = 1000;
  const inventory = await cloudflare.getWorkersRoutes({ zoneId, maxItems }, { provider });
  if (inventory.results.length >= maxItems) {
    throw new pulumi.RunError('Worker-route lookup reached its result limit; refusing an incomplete inventory.');
  }
  for (const pattern of [`${domainName}/blog/*`, `*.${domainName}/blog/*`]) {
    const matches = inventory.results.filter(route => route.pattern === pattern);
    if (matches.length !== 1 || !/^[a-f0-9]{32}$/.test(matches[0].id) || matches[0].script !== 'redirects') {
      throw new pulumi.RunError(`Expected one existing route to redirects for ${pattern}; review the external route configuration.`);
    }
  }
}
