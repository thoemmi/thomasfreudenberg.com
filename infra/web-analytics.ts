import * as cloudflare from '@pulumi/cloudflare';

// Adopt the existing site with the reviewed CLI import before using this declaration.
export function declareExistingWebAnalytics(settings: {
  accountId: string;
  zoneId: string;
  preserveEnabled: boolean;
  provider: cloudflare.Provider;
}): cloudflare.WebAnalyticsSite {
  return new cloudflare.WebAnalyticsSite('website-analytics', {
    accountId: settings.accountId,
    zoneTag: settings.zoneId,
    // Cloudflare's RUM enabled switch only works in automatic mode.
    autoInstall: true,
    enabled: false,
    // Retain the adopted value; EU inclusion has no effect while RUM is disabled.
    lite: false
  }, {
    provider: settings.provider,
    // Neither widget setup nor DNS adoption may switch off RUM.
    ignoreChanges: settings.preserveEnabled ? ['enabled'] : undefined,
    protect: true
  });
}
