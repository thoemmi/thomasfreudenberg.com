import * as cloudflare from '@pulumi/cloudflare';
import * as pulumi from '@pulumi/pulumi';
import type { Hosting } from './hosting';
import { declareApexDomain, requireProductionWorker, websiteDomains } from './worker-domains';
import { requireWwwRedirect } from './website-rules';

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
const wwwPages = '185.199.109.153';
const wwwPlaceholder = '192.0.2.1';

async function addresses({ zoneId, provider }: Website, name: string) {
  const { results } = await cloudflare.getDnsRecords({ zoneId, name: { exact: name }, maxItems }, { provider });
  if (results.length >= maxItems || results.some(r => r.name !== name)) {
    throw new pulumi.RunError(`Incomplete or ambiguous DNS inventory for ${name}.`);
  }
  return results.filter(r => ['A', 'AAAA', 'CNAME'].includes(r.type));
}

function checkRecord(record: cloudflare.GetDnsRecordsResult['results'][number]) {
  if (record.type !== 'A' || !/^[a-f0-9]{32}$/.test(record.id) || record.ttl !== 1 || record.proxied !== true ||
      record.privateRouting === true || record.comment || record.tags?.length ||
      Object.values(record.settings ?? {}).some(value => value !== false && value != null)) {
    throw new pulumi.RunError(`Unexpected DNS settings for ${record.name} / ${record.content}.`);
  }
}

export async function declareWebsiteHosts(settings: Website) {
  const { domainName, zoneId, provider, hosting, adopt } = settings;
  const www = `www.${domainName}`;
  const [wwwRecords, apexRecords, domains] = await Promise.all([
    addresses(settings, www), addresses(settings, domainName), websiteDomains(settings)
  ]);

  // Only the two explicit in-place updates accept either endpoint, including a retry.
  const current = wwwRecords[0];
  const wwwTarget = hosting.www === 'redirect' || hosting.www === 'to-redirect' ? wwwPlaceholder : wwwPages;
  if (domains.some(d => d.hostname === www) || wwwRecords.length !== 1 ||
      ![wwwPages, wwwPlaceholder].includes(current.content) ||
      ((hosting.www === 'pages' || hosting.www === 'redirect') && current.content !== wwwTarget)) {
    throw new pulumi.RunError(`Unexpected DNS or Custom Domain for ${www}.`);
  }
  checkRecord(current);
  if (wwwTarget === wwwPlaceholder && current.content !== wwwTarget) await requireWwwRedirect(settings);

  const mode = hosting.apex;
  const bindings = domains.filter(d => d.hostname === domainName);
  const binding = bindings[0];
  if (bindings.length > 1 || (binding && (binding.service !== settings.service || binding.zoneId !== zoneId))) {
    throw new pulumi.RunError(`Unexpected Custom Domain owner for ${domainName}.`);
  }

  const useDomain = mode === 'attach' || mode === 'release-domain';
  if (useDomain) {
    if (!binding && (mode !== 'attach' || apexRecords.length)) {
      throw new pulumi.RunError(`Expected an existing binding or an empty hostname ready to attach: ${domainName}.`);
    }
    if (binding && (!binding.enabled || binding.previewsEnabled)) {
      throw new pulumi.RunError(`Unexpected routing settings for ${domainName}.`);
    }
  } else if (binding && mode !== 'detached') {
    throw new pulumi.RunError(`Detach ${domainName} before restoring DNS.`);
  }

  const pages = [108, 109, 110, 111].map(octet => {
    const content = `185.199.${octet}.153`;
    const record = apexRecords.find(r => r.type === 'A' && r.content === content);
    return { octet, content, record };
  });
  if (!binding && !useDomain) {
    for (const { record, content } of pages) {
      if (record) checkRecord(record);
      else if (mode !== 'restore' && mode !== 'detached') {
        throw new pulumi.RunError(`Missing Pages record for ${domainName} / ${content}.`);
      }
    }
    const matched = new Set(pages.map(r => r.record?.id).filter(Boolean));
    if (matched.size !== apexRecords.length) {
      throw new pulumi.RunError(`Duplicate or conflicting DNS records for ${domainName}.`);
    }
  }

  const needsWorker = !binding && (mode === 'attach' || mode === 'release-dns' ||
    (mode === 'detached' && apexRecords.length > 0));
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

  // No declarations until both hosts pass. Only the apex ever releases DNS protection.
  function declareAddress(resourceName: string, name: string, content: string, id: string | undefined, protect: boolean) {
    new cloudflare.DnsRecord(resourceName, {
      zoneId, type: 'A', name, content, ttl: 1, proxied: true
    }, { provider, protect, import: adopt ? `${zoneId}/${id}` : undefined });
  }
  declareAddress('website-www', www, wwwTarget, current.id, true);
  if (useDomain) {
    declareApexDomain(settings, mode !== 'release-domain');
  } else if (mode !== 'detached') {
    for (const { octet, content, record } of pages) {
      declareAddress(`website-apex-${octet}`, domainName, content, record?.id, mode !== 'release-dns');
    }
  }
}
