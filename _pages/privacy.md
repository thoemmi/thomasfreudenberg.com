---
permalink: /privacy/
layout: single
title: Privacy Statement
---

> **Migration draft — not approved for publication.** This statement describes the planned Cloudflare version, not the current live blog. [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages#data-collection) still serves the live blog behind Cloudflare and records visitor IP addresses for security. The live blog can still load Gravatar directly. The production Worker is private and the new comment service is not live. The proposed legal bases, applicable provider terms and production settings still need review.

## Contact

I’m {{ site.author.name }}, the operator of this personal blog and the controller responsible for the processing described below. You can reach me at [{{ site.email }}](mailto:{{ site.email }}).

If you email me, I use your address, message and any details you include to respond. I keep this correspondence for as long as needed to resolve the matter, meet legal obligations or handle legal claims. I don’t add you to a mailing list.

## Why I process personal data

The proposed basis is Article 6(1)(f) GDPR. My legitimate interests are:

- **Running the blog:** delivering pages, finding broken links and diagnosing slow or failed requests.
- **Preventing abuse:** protecting the blog and its public GitHub repository from automated submissions and excessive requests.
- **Public discussion:** reviewing contributions in the open, recording moderation decisions and keeping the discussion available with the article.
- **Avatars and code examples:** helping readers recognise commenters across discussions and showing code examples from the original GitHub Gists.
- **Correspondence:** answering your questions and resolving problems you report.

Where I must process your information to meet a legal obligation, such as responding to a data protection request, the basis is Article 6(1)(c) GDPR.

## Reading the blog

Cloudflare hosts and protects this site. When you request a page or file, Cloudflare receives your IP address, the requested URL, browser information and the time of the request. Cloudflare also uses request information to identify and block abuse.

Article images and the blog’s own stylesheets and fonts are served from this website. Some articles embed code examples called GitHub Gists. On those pages, your browser contacts GitHub automatically to load the example. GitHub receives connection and request information, including your IP address, even if you don’t click a link.

**Statistics.** The Cloudflare Web Analytics browser beacon (Real User Monitoring, or RUM) is disabled for all visitors. I don’t use another browser analytics script. Cloudflare’s [server-side statistics](https://developers.cloudflare.com/analytics/account-and-zone-analytics/zone-analytics/) can still show request counts, data transferred and security events. Turning off the beacon did not erase historical data or make delivery and security records anonymous.

## Troubleshooting

The Cloudflare Worker is the code that handles comments and avatar requests. Files served directly without running this code do not generate a Worker trace.

**Error logs.** For technical failures, the blog records the failed step, a predefined error category and, where available, the upstream HTTP status. These messages exclude comment text, email addresses and hashes, IP addresses, URLs, credentials and raw error messages. Successful requests, invalid form entries and ordinary rate-limit rejections do not generate these messages.

For the Worker, automatic per-request logs and external exports are disabled. Cloudflare may still attach timestamps and request identifiers to error records or record uncaught exceptions.

**Request traces.** To diagnose intermittent failures and delays, the configuration requests a [trace](https://developers.cloudflare.com/workers/observability/traces/) for every Worker invocation, including successful requests. A trace shows which steps ran and how long they took. Collection limits mean that not every trace is necessarily stored.

Traces may include [request and service-call details](https://developers.cloudflare.com/workers/observability/traces/spans-and-attributes/) such as status codes, URL paths, browser and device information, selected HTTP headers and approximate location. Query strings are removed, but a path can still contain a commenter’s email hash or a comment submission ID. I use these records for troubleshooting, not visitor analytics.

## Comments and the public GitHub repository

You can use a pseudonym. A display name and message are required. The website and email fields are optional. Leave the email field blank if you don’t want an email hash published.

If you enter an email address, your browser sends it to the comment service on Cloudflare. The service converts it to a SHA-256 hash for Gravatar. It does not use it to contact you. A hash is not anonymous: someone who guesses your email address can compare hashes or link comments across sites. Historical comments may use an older hash format.

After validation and the security checks below, the service writes your display name, message, optional website, email hash if supplied, timestamp and submission identifier to a branch of this blog’s [public GitHub repository](https://github.com/thoemmi/thomasfreudenberg.com). It then opens a pull request for review.

**These details are public on GitHub before the comment is approved for display in the blog.** Only approved comments appear in the blog. Rejecting a comment or closing its pull request does not make the GitHub submission private.

The service does not add your raw email address, IP address or Turnstile token to the public record. A public file can exist even if you see an error after it was written. Don’t include confidential information or another person’s private details in the public fields. To reduce accidental duplicates, the form keeps your entered values and a retry identifier in the current page’s memory, not in local or session storage.

**How long comments remain.** Comments have no automatic expiry. I keep published comments with their articles to preserve the discussion. Public review records, including rejected submissions, can remain in GitHub’s history. Removing a comment from the blog does not erase its pull request, Git history, forks or cached copies.

For corrections or removal, email me the article, comment or pull request URL. I assess requests individually, taking account of applicable rights, freedom of expression and any legal claims. Where erasure is required, I also address records and copies under my control. I cannot guarantee removal of every independent copy.

## Spam protection

Reading an article or typing a draft does not load Cloudflare Turnstile. Only when you try to submit a comment that passes the browser’s form checks does the security widget load. Without a successful check, the comment cannot be submitted. You can try again without losing your draft.

Cloudflare’s [Turnstile privacy notice](https://www.cloudflare.com/turnstile-privacy-policy/) describes signals such as your IP address, TLS fingerprint, browser information and the site you are visiting. Cloudflare processes these signals on my behalf to block bots. It also acts as a separate controller to improve bot detection, for which it cites its own legitimate interests.

The blog checks the resulting token with Cloudflare before writing to GitHub. That verification request contains the token and a server credential, not your comment or email address. Turnstile’s optional [pre-clearance cookie](https://developers.cloudflare.com/cloudflare-challenges/concepts/clearance/) is not enabled. The service also uses your IP address to limit repeated requests. The limits count requests over short intervals; they do not determine how long security records are retained.

## Gravatar avatars

Comment avatars are loaded through this website’s Cloudflare Worker at `/avatars/...`, not directly from Gravatar in your browser. The Worker and your browser can cache an image for a day. Readers can share a cached copy at the same Cloudflare location, so a page view does not necessarily trigger a request to Gravatar.

When an image is not cached, the Worker requests it from Gravatar, an Automattic service. Gravatar receives the server request and the commenter’s email hash, if present, not the original email address. Without a hash, the Worker requests a generic image.

The Worker makes a new request without copying your cookies, referrer or browser identifier. It masks visitor IP headers before sending the request. Cloudflare handles the outgoing connection, so this does not guarantee which headers ultimately reach Gravatar. The Worker does not pass on upstream cookies or redirects and does not fall back to a direct browser request.

See [Gravatar’s data privacy information](https://support.gravatar.com/privacy-and-security/data-privacy/) and [Automattic’s privacy policy](https://automattic.com/privacy/).

## Retention of technical data

- **Worker logs and traces:** Cloudflare documents [seven days of retention](https://developers.cloudflare.com/observability/pricing/) on the Free plan. This is not a deletion deadline for all Cloudflare records.
- **Other Cloudflare records:** [Cloudflare’s privacy policy](https://www.cloudflare.com/privacypolicy/) describes retention based on purpose, sensitivity, security risks, alternatives and legal obligations. I can review 31 days of website request statistics and [seven days of Turnstile statistics](https://developers.cloudflare.com/turnstile/plans/). Those reporting windows do not tell us when all underlying data is deleted.
- **GitHub:** its [privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement#security-and-retention) ties retention to account activity, service purposes, legal duties, disputes and enforcing agreements. These records are separate from the public repository history.
- **Gravatar/Automattic:** [Automattic](https://automattic.com/privacy/#how-long-we-keep-information) generally keeps information for as long as needed for its stated purposes and legal obligations. Its example of about 30 days for website server logs is not a guaranteed limit for Gravatar requests.

## Providers and international processing

These services may process data in the United States and other countries outside the European Economic Area. The European Commission’s [adequacy decision for the EU–US Data Privacy Framework](https://commission.europa.eu/law/law-topic/data-protection/international-dimension-data-protection/adequacy-decisions_en) applies only to covered recipients and transfers.

**Cloudflare, Inc.** processes covered customer data on my behalf under its [Data Processing Addendum](https://www.cloudflare.com/cloudflare-customer-dpa/), incorporated into its [Self-Serve Agreement](https://www.cloudflare.com/terms/) where applicable. Cloudflare describes participation in the EU–US Data Privacy Framework and standard contractual clauses for transfers where required. Its separate role in improving Turnstile is described above.

**GitHub** receives public comment submissions and requests for embedded code examples. Its [privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement) identifies GitHub, Inc. or GitHub B.V. as controllers for processing covered by that statement. It describes participation in the EU–US Data Privacy Framework and the use of standard contractual clauses.

**Gravatar/Automattic.** [Automattic’s privacy policy](https://automattic.com/privacy/) identifies Aut O’Mattic A8C Ireland Ltd. for users in Europe and Automattic Inc. for certain additional processing. It describes contractual safeguards for international transfers. I have not independently confirmed the exact recipient and transfer mechanism for server-side [Gravatar](https://automattic.com/tos/) requests. The [Automattic certification](https://www.dataprivacyframework.gov/participant/4709) reviewed for WordPress VIP/Parse.ly does not establish coverage for Gravatar.

You can email me to ask which safeguards apply and how to obtain a copy. The linked notices also explain how to contact each provider.

## Your rights and how to make a request

Under the GDPR, subject to its conditions, you can request access and a copy of your personal data, correction of inaccurate or incomplete data, erasure, or restriction of processing. Data portability applies to data you provided where automated processing is based on consent or a contract; it is not a general export entitlement for every legitimate-interest activity. Where consent is the basis, it can be withdrawn for the future without making earlier lawful processing unlawful. See the [European Commission's explanation of your rights](https://commission.europa.eu/law/law-topic/data-protection/information-individuals_en).

**Right to object:** where processing relies on Article 6(1)(f) GDPR, you may object for reasons relating to your situation. That processing must stop unless overriding compelling grounds can be demonstrated, or it is needed for establishing, exercising or defending legal claims. This is separate from merely asking for a comment edit.

Email the contact address above and identify the relevant record or URL where possible. Only information reasonably needed to locate the data and verify the request should be supplied. Requests are handled without undue delay, normally within one month; if a lawful extension is needed because of complexity or the number of requests, you will be told within that first month. See the [EDPB's request-handling guidance](https://www.edpb.europa.eu/sme/be-compliant/respect-individuals-rights_en).

You can also complain to a data-protection supervisory authority, especially in the country of your usual residence, workplace or the alleged infringement, without first contacting me. The [EDPB lists the European supervisory authorities](https://www.edpb.europa.eu/about-edpb/about-edpb/members_en).
