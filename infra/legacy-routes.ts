import * as cloudflare from '@pulumi/cloudflare';
import * as pulumi from '@pulumi/pulumi';

export async function declareExistingLegacyRoutes(settings: {
  domainName: string;
  zoneId: string;
  provider: cloudflare.Provider;
}): Promise<cloudflare.WorkersRoute[]> {
  const { domainName, zoneId, provider } = settings;
  const definitions = [
    { resourceName: 'legacy-blog-apex', pattern: `${domainName}/blog/*` },
    { resourceName: 'legacy-blog-subdomains', pattern: `*.${domainName}/blog/*` }
  ];
  const maxItems = 1000;
  const inventory = await cloudflare.getWorkersRoutes({ zoneId, maxItems }, { provider });
  if (inventory.results.length >= maxItems) {
    throw new pulumi.RunError('Worker-route lookup reached its result limit; refusing an incomplete inventory.');
  }
  const reviewed = definitions.map(definition => {
    const matches = inventory.results.filter(route => route.pattern === definition.pattern);
    if (matches.length !== 1 || !/^[a-f0-9]{32}$/.test(matches[0].id) || matches[0].script !== 'redirects') {
      throw new pulumi.RunError(`Expected one existing route to redirects for ${definition.pattern}; review before adoption.`);
    }
    return { ...definition, id: matches[0].id };
  });

  return reviewed.map(route => new cloudflare.WorkersRoute(route.resourceName, {
    zoneId,
    pattern: route.pattern,
    script: 'redirects'
  }, {
    provider,
    protect: true,
    // Remove only after a separately approved adoption; never create replacement routes.
    import: `${zoneId}/${route.id}`
  }));
}
