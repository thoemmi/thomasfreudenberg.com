import * as cloudflare from '@pulumi/cloudflare';
import * as pulumi from '@pulumi/pulumi';
import { declareExistingWebAnalytics } from './web-analytics';
import { hostingStage } from './hosting';
import { declareWebsiteHosts } from './website-dns';
import { declareWebsiteRules } from './website-rules';
import { verifyLegacyRoutes } from './legacy-routes';

const config = new pulumi.Config();
const domainName = config.require('domainName');
const previewHostname = config.require('commentHostname');
const websiteHosting = config.require('websiteHosting');
const hosting = hostingStage(websiteHosting);
const adopt = websiteHosting === 'github-pages' || websiteHosting === 'adopt';

for (const [name, value] of Object.entries({ domainName, commentHostname: previewHostname })) {
  if (value !== value.trim() || value.length > 253 || !value.includes('.') ||
      !value.split('.').every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) {
    throw new pulumi.RunError(`${name} must be a lowercase hostname without a scheme, port, path, or wildcard.`);
  }
}
if (previewHostname === domainName || previewHostname.endsWith('.' + domainName) || domainName.endsWith('.' + previewHostname)) {
  throw new pulumi.RunError('Preview and production Turnstile hostnames must not overlap.');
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

  const website = { domainName, zoneId: zone.id, provider };
  await verifyLegacyRoutes(website);
  const previewName = `${pulumi.getProject()}-${pulumi.getStack()}-comments`;
  const productionName = `${previewName}-apex`;
  if (hosting) {
    await declareWebsiteHosts({
      ...website, adopt, hosting, accountId, service: pulumi.getProject(), productionWidgetName: productionName
    });
    declareWebsiteRules({ ...website, hosting });
  }
  declareExistingWebAnalytics({
    accountId, zoneId: zone.id, provider, preserveEnabled: !hosting || websiteHosting === 'adopt'
  });
  const widget = (id: string, name: string, hostname: string) => new cloudflare.TurnstileWidget(id, {
    accountId,
    name,
    domains: [hostname],
    mode: 'managed',
    clearanceLevel: 'no_clearance',
    botFightMode: false,
    offlabel: false,
    region: 'world'
  }, { provider, protect: true });
  return {
    preview: widget('comment-turnstile', previewName, previewHostname),
    production: widget('production-comment-turnstile', productionName, domainName)
  };
}

const widgets = pulumi.output(configureInfrastructure());
// Retain the existing preview output names and keep both Worker secrets encrypted.
export const turnstileHostname = previewHostname;
export const turnstileSiteKey = widgets.preview.sitekey;
export const turnstileSecretKey = pulumi.secret(widgets.preview.secret);
export const productionTurnstileHostname = domainName;
export const productionTurnstileSiteKey = widgets.production.sitekey;
export const productionTurnstileSecretKey = pulumi.secret(widgets.production.secret);
