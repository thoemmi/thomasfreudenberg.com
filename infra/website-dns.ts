import * as cloudflare from '@pulumi/cloudflare';
import * as pulumi from '@pulumi/pulumi';
import type { Hosting } from './hosting';
import { declareWebsiteWorkerDomain, requireProductionWorker, websiteDomains } from './worker-domains';

interface Website {
  domainName: string;
  accountId: string;
  zoneId: string;
  provider: cloudflare.Provider;
  service: string;
  productionWidgetName: string;
  hosting: Hosting;
  adopt: boolean;
}

const maxItems = 1000;

export async function declareWebsiteHosts(settings: Website) {
  const { domainName, zoneId, provider, hosting, adopt } = settings;
  const hosts = [
    { host: 'www', name: `www.${domainName}`, octets: [109] },
    { host: 'apex', name: domainName, octets: [108, 109, 110, 111] }
  ] as const;
  // The initial Pages inventory needs DNS Read only. Transitions must also
  // establish which Worker, if any, owns each hostname.
  const domains = hosting.www === 'pages' && hosting.apex === 'pages' ? [] : await websiteDomains(settings);
  const reviewed = await Promise.all(hosts.map(async ({ host, name, octets }) => {
    const mode = hosting[host];
    const { results } = await cloudflare.getDnsRecords({ zoneId, name: { exact: name }, maxItems }, { provider });
    if (results.length >= maxItems || results.some(r => r.name !== name)) {
      throw new pulumi.RunError(`Incomplete or ambiguous DNS inventory for ${name}.`);
    }
    const addresses = results.filter(r => ['A', 'AAAA', 'CNAME'].includes(r.type));
    const bindings = domains.filter(d => d.hostname === name);
    const binding = bindings[0];
    if (bindings.length > 1 || (binding && (binding.service !== settings.service || binding.zoneId !== zoneId))) {
      throw new pulumi.RunError(`Unexpected Custom Domain owner for ${name}.`);
    }

    if (mode === 'worker' || mode === 'attach' || mode === 'release-domain') {
      if (!binding && (mode !== 'attach' || addresses.length)) {
        throw new pulumi.RunError(`Expected an existing binding or an empty hostname ready to attach: ${name}.`);
      }
      if (binding && (!binding.enabled || binding.previewsEnabled)) {
        throw new pulumi.RunError(`Unexpected routing settings for ${name}.`);
      }
      return { host, name, mode, needsWorker: !binding };
    }

    // Detach is a distinct, repeatable update in either direction. A managed
    // DNS record belongs to the domain and must disappear before recovery.
    if (binding) {
      if (mode !== 'detached') throw new pulumi.RunError(`Detach ${name} before restoring DNS.`);
      return { host, name, mode, needsWorker: false };
    }

    const records = octets.map(octet => {
      const content = `185.199.${octet}.153`;
      const record = addresses.find(r => r.type === 'A' && r.content === content);
      if (!record && mode !== 'restore' && mode !== 'detached') {
        throw new pulumi.RunError(`Missing Pages record for ${name} / ${content}.`);
      }
      if (record && (!/^[a-f0-9]{32}$/.test(record.id) || record.ttl !== 1 || record.proxied !== true ||
          record.privateRouting === true || record.comment || record.tags?.length ||
          Object.values(record.settings ?? {}).some(value => value !== false && value != null))) {
        throw new pulumi.RunError(`Unexpected DNS settings for ${name} / ${content}.`);
      }
      const resourceName = host === 'www' ? 'website-www' : `website-apex-${octet}`;
      return { resourceName, content, id: record?.id };
    });
    const matched = new Set(records.map(r => r.id).filter(Boolean));
    if (matched.size !== addresses.length) {
      throw new pulumi.RunError(`Duplicate or conflicting DNS records for ${name}.`);
    }
    const needsWorker = mode === 'release-dns' || (mode === 'detached' && addresses.length > 0);
    return { host, name, mode, records, needsWorker };
  }));

  const needsWorker = reviewed.some(host => host.needsWorker);
  // Do not mix the first widget creation into the DNS import.
  if (adopt || needsWorker) {
    const inventory = await cloudflare.getTurnstileWidgets({ accountId: settings.accountId, maxItems }, { provider });
    const widgets = inventory.results.filter(widget => widget.name === settings.productionWidgetName);
    if (inventory.results.length >= maxItems || widgets.length !== 1 || widgets[0].mode !== 'managed' ||
        widgets[0].domains.length !== 1 || widgets[0].domains[0] !== domainName) {
      throw new pulumi.RunError('Expected one existing managed production Turnstile widget for the apex.');
    }
  }
  if (needsWorker) await requireProductionWorker(settings);

  // Declare neither side until both hosts have passed inventory checks. During
  // recovery the original URNs retain surviving records; only missing ones are new.
  for (const { host, name, mode, records } of reviewed) {
    if (mode === 'detached') continue;
    if (!records) {
      declareWebsiteWorkerDomain(settings, host, name, mode !== 'release-domain');
      continue;
    }
    for (const record of records) {
      new cloudflare.DnsRecord(record.resourceName, {
        zoneId, type: 'A', name, content: record.content, ttl: 1, proxied: true
      }, {
        provider,
        protect: mode !== 'release-dns',
        import: adopt ? `${zoneId}/${record.id}` : undefined
      });
    }
  }
}
