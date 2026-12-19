import * as cloudflare from '@pulumi/cloudflare';
import type { Hosting } from './hosting';

export function declareWebsiteRules(settings: {
  domainName: string;
  zoneId: string;
  provider: cloudflare.Provider;
  hosting: Hosting;
}): cloudflare.Ruleset[] {
  const { domainName, zoneId, provider, hosting: { redirects, rateLimit } } = settings;
  const rules: cloudflare.Ruleset[] = [];
  if (redirects !== 'off') {
    rules.push(new cloudflare.Ruleset('website-canonical-redirect', {
      zoneId,
      name: 'Website canonical redirect',
      kind: 'zone',
      phase: 'http_request_dynamic_redirect',
      rules: [{
        ref: 'legacy_rss_to_feed',
        description: 'Permanently redirect the legacy ASP.NET feed to the canonical feed.',
        enabled: true,
        expression: `http.host in {"${domainName}" "www.${domainName}"} and lower(http.request.uri.path) eq "/blog/rss.aspx"`,
        action: 'redirect',
        actionParameters: {
          fromValue: {
            statusCode: 301,
            preserveQueryString: false,
            targetUrl: { value: `https://${domainName}/feed.xml` }
          }
        }
      }, ...(redirects !== 'rss' ? [{
        ref: 'www_to_apex',
        description: 'Redirect www to the HTTPS apex, preserving path and query.',
        enabled: true,
        expression: `http.host eq "www.${domainName}"`,
        action: 'redirect',
        actionParameters: {
          fromValue: {
            statusCode: 308,
            preserveQueryString: true,
            targetUrl: { expression: `concat("https://${domainName}", raw.http.request.uri.path)` }
          }
        }
      }] : [])]
    }, { provider, protect: redirects !== 'release' }));
  }
  if (rateLimit !== 'off') {
    rules.push(new cloudflare.Ruleset('comment-edge-rate-limit', {
      zoneId,
      name: 'Comment API rate limit',
      kind: 'zone',
      phase: 'http_ratelimit',
      rules: [{
        ref: 'comment_api_rate_limit',
        description: 'Limit /api/comments across all proxied zone hostnames and methods.',
        enabled: true,
        expression: 'http.request.uri.path eq "/api/comments"',
        action: 'block',
        ratelimit: {
          characteristics: ['cf.colo.id', 'ip.src'],
          period: 10,
          requestsPerPeriod: 10,
          mitigationTimeout: 10,
          requestsToOrigin: false
        }
      }]
    }, { provider, protect: rateLimit !== 'release' }));
  }
  return rules;
}
