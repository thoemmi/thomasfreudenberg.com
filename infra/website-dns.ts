import * as cloudflare from '@pulumi/cloudflare';
import * as pulumi from '@pulumi/pulumi';

export async function declareExistingWebsiteDns(settings: {
  domainName: string;
  zoneId: string;
  provider: cloudflare.Provider;
}): Promise<cloudflare.DnsRecord[]> {
  const { domainName, zoneId, provider } = settings;
  const definitions = [
    ...[108, 109, 110, 111].map(octet => ({
      resourceName: `website-apex-${octet}`,
      name: domainName,
      content: `185.199.${octet}.153`
    })),
    { resourceName: 'website-www', name: `www.${domainName}`, content: '185.199.109.153' }
  ];
  const inventories = await Promise.all([domainName, `www.${domainName}`].map(name =>
    cloudflare.getDnsRecords({ zoneId, name: { exact: name }, type: 'A', match: 'all', maxItems: 1000 }, { provider })
  ));
  const records = inventories.flatMap(inventory => inventory.results);
  if (records.length !== definitions.length) {
    throw new pulumi.RunError('Expected exactly the five existing website A records; refusing a partial or changed inventory.');
  }

  // Validate every existing identity before declaring any managed DNS resource.
  const reviewed = definitions.map(definition => {
    const matches = records.filter(record => record.type === 'A' && record.name === definition.name && record.content === definition.content);
    if (matches.length !== 1 || !/^[a-f0-9]{32}$/.test(matches[0].id)) {
      throw new pulumi.RunError(`Expected one existing A record for ${definition.name} / ${definition.content}.`);
    }
    const record = matches[0];
    if (record.ttl !== 1 || record.proxied !== true || record.privateRouting === true ||
        record.comment || record.tags?.length ||
        Object.values(record.settings ?? {}).some(value => value !== false && value != null)) {
      throw new pulumi.RunError(`DNS settings for ${definition.name} / ${definition.content} changed; review before adoption.`);
    }
    return { ...definition, id: record.id };
  });

  return reviewed.map(record => new cloudflare.DnsRecord(record.resourceName, {
    zoneId,
    type: 'A',
    name: record.name,
    content: record.content,
    ttl: 1,
    proxied: true
  }, {
    provider,
    protect: true,
    // One-time adoption identity; remove after a separately approved actual import.
    import: `${zoneId}/${record.id}`
  }));
}
