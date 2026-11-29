import * as cloudflare from '@pulumi/cloudflare';

// Adopt the existing site with the reviewed CLI import before using this declaration.
export function declareExistingWebAnalytics(settings: {
  accountId: string;
  zoneId: string;
  provider: cloudflare.Provider;
}): cloudflare.WebAnalyticsSite {
  return new cloudflare.WebAnalyticsSite('website-analytics', {
    accountId: settings.accountId,
    zoneTag: settings.zoneId,
    // Match the adopted site's reviewed automatic setup and EU policy.
    autoInstall: true,
    enabled: true,
    lite: false
  }, {
    provider: settings.provider,
    protect: true
  });
}
