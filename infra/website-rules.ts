import * as cloudflare from '@pulumi/cloudflare';
import * as pulumi from '@pulumi/pulumi';
import type { Hosting } from './hosting';

const redirectPhase = 'http_request_dynamic_redirect';

function rssRedirect(domainName: string) {
  return {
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
  };
}

function wwwRedirect(domainName: string) {
  return {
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
  };
}

// A placeholder address cannot serve a request if the redirect is missing.
export async function requireWwwRedirect({ domainName, zoneId, provider }: {
  domainName: string; zoneId: string; provider: cloudflare.Provider;
}) {
  const maxItems = 1000;
  const { rulesets } = await cloudflare.getRulesets({ zoneId, maxItems }, { provider });
  const matches = rulesets.filter(r => r.kind === 'zone' && r.phase === redirectPhase);
  if (rulesets.length >= maxItems || matches.length !== 1 || !/^[a-f0-9]{32}$/.test(matches[0].id)) {
    throw new pulumi.RunError('Expected one existing zone redirect entrypoint before switching www.');
  }
  const { rules } = await cloudflare.getRuleset({ zoneId, id: matches[0].id }, { provider });
  const expected = [rssRedirect(domainName), wwwRedirect(domainName)];
  // A broader first rule would shadow the www redirect.
  const matchesLive = expected.every((rule, index) => {
    const live = rules[index];
    const actual = live?.actionParameters?.fromValue;
    const target = rule.actionParameters.fromValue;
    return live?.enabled && live.ref === rule.ref && live.action === rule.action &&
      live.expression === rule.expression && actual?.statusCode === target.statusCode &&
      (actual.preserveQueryString ?? false) === target.preserveQueryString &&
      ('value' in target.targetUrl
        ? actual.targetUrl?.value === target.targetUrl.value
        : actual.targetUrl?.expression === target.targetUrl.expression);
  });
  if (rules.length !== expected.length || !matchesLive) {
    throw new pulumi.RunError('Verify the live www redirect before switching its DNS target.');
  }
}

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
      phase: redirectPhase,
      rules: [rssRedirect(domainName), ...(redirects !== 'rss' ? [wwwRedirect(domainName)] : [])]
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
