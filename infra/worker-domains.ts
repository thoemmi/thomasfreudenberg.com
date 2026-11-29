import * as cloudflare from '@pulumi/cloudflare';

export function declareWebsiteWorkerDomains(settings: {
  domainName: string;
  accountId: string;
  zoneId: string;
  service: string;
  provider: cloudflare.Provider;
}): cloudflare.WorkersCustomDomain[] {
  const { domainName, accountId, zoneId, service, provider } = settings;
  return [
    { resourceName: 'website-apex-domain', hostname: domainName },
    { resourceName: 'website-www-domain', hostname: `www.${domainName}` }
  ].map(domain => new cloudflare.WorkersCustomDomain(domain.resourceName, {
    accountId,
    zoneId,
    hostname: domain.hostname,
    service,
    enabled: true,
    previewsEnabled: false
  }, { provider, protect: true }));
}
