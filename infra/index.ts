import * as cloudflare from '@pulumi/cloudflare';
import * as pulumi from '@pulumi/pulumi';
import { declareExistingWebAnalytics } from './web-analytics';
import { declareExistingWebsiteDns } from './website-dns';
import { declareWebsiteWorkerDomains } from './worker-domains';
import { declareWebsiteRules } from './website-rules';
import { declareExistingLegacyRoutes } from './legacy-routes';

const config = new pulumi.Config();
const domainName = config.require('domainName');
const hostname = config.require('commentHostname');
const websiteHosting = config.get('websiteHosting') ?? 'github-pages';
if (websiteHosting !== 'github-pages' && websiteHosting !== 'workers') {
  throw new pulumi.RunError('websiteHosting must be github-pages or workers. Switching to workers requires a separately approved DNS cutover.');
}

for (const [name, value] of Object.entries({ domainName, commentHostname: hostname })) {
  if (value !== value.trim() || value.length > 253 || !value.includes('.') ||
      !value.split('.').every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) {
    throw new pulumi.RunError(`${name} must be a lowercase hostname without a scheme, port, path, or wildcard.`);
  }
}

const apiToken = process.env.CLOUDFLARE_API_TOKEN
  ? pulumi.secret(process.env.CLOUDFLARE_API_TOKEN)
  : new pulumi.Config('cloudflare').getSecret('apiToken');
if (!apiToken) {
  throw new pulumi.RunError('Supply one Cloudflare token through CLOUDFLARE_API_TOKEN or encrypted cloudflare:apiToken configuration.');
}
const provider = new cloudflare.Provider('cloudflare', {
  apiToken
});

async function configureInfrastructure() {
  // The provider paginates internally but truncates at maxItems without a completion flag.
  const maxItems = 1000;
  const zones = await cloudflare.getZones({ name: domainName, maxItems }, { provider });
  if (zones.results.length >= maxItems) {
    throw new pulumi.RunError('Zone lookup reached its result limit; refusing an incomplete inventory.');
  }
  const matchingZones = zones.results.filter(zone => zone.name === domainName);
  if (matchingZones.length !== 1) {
    throw new pulumi.RunError(`Expected exactly one accessible zone for ${domainName}; found ${matchingZones.length}. Check token scope and existing zones.`);
  }
  const zone = matchingZones[0];
  const accountId = zone.account.id;
  if (!/^[a-f0-9]{32}$/.test(accountId) || !/^[a-f0-9]{32}$/.test(zone.id)) {
    throw new pulumi.RunError('Zone lookup returned an invalid account or zone ID.');
  }

  const sites = await cloudflare.getWebAnalyticsSites({ accountId, maxItems }, { provider });
  if (sites.results.length >= maxItems) {
    throw new pulumi.RunError('Analytics lookup reached its result limit; refusing an incomplete inventory.');
  }
  const matchingSites = sites.results.filter(site => site.ruleset?.zoneTag === zone.id);
  if (matchingSites.length !== 1) {
    throw new pulumi.RunError(`Expected exactly one existing Analytics site for ${domainName}; found ${matchingSites.length}. No site will be created automatically.`);
  }
  const siteId = matchingSites[0].siteTag;
  if (!/^[a-f0-9]{32}$/.test(siteId)) {
    throw new pulumi.RunError('Analytics lookup returned an invalid site ID.');
  }

  // Resolve all lookup results before declaring managed infrastructure.
  // Preserve the existing redirect service in both hosting modes.
  await declareExistingLegacyRoutes({ domainName, zoneId: zone.id, provider });
  // Custom Domains own their DNS; never declare the old A records alongside them.
  if (websiteHosting === 'github-pages') {
    await declareExistingWebsiteDns({ domainName, zoneId: zone.id, provider });
  } else {
    // Wrangler must publish this separate production Worker before an approved cutover.
    declareWebsiteWorkerDomains({ domainName, accountId, zoneId: zone.id, service: pulumi.getProject(), provider });
  }
  // The legacy feed redirect must run before /blog/* reaches the old redirect Worker.
  declareWebsiteRules({ domainName, zoneId: zone.id, provider, workersHosting: websiteHosting === 'workers' });
  declareExistingWebAnalytics({ accountId, zoneId: zone.id, provider });
  return new cloudflare.TurnstileWidget('comment-turnstile', {
    accountId,
    name: `${pulumi.getProject()}-${pulumi.getStack()}-comments`,
    domains: [hostname],
    mode: 'managed',
    clearanceLevel: 'no_clearance',
    botFightMode: false,
    offlabel: false,
    region: 'world'
  }, { provider, protect: true });
}

const widget = configureInfrastructure();
export const turnstileHostname = hostname;
export const turnstileSiteKey = pulumi.output(widget).apply(value => value.sitekey);
// Keep the handoff value encrypted/redacted even if provider output metadata changes.
export const turnstileSecretKey = pulumi.secret(pulumi.output(widget).apply(value => value.secret));
