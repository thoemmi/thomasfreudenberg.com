---
permalink: /privacy/
layout: single
title: Privacy Statement
---

> Migration draft — not approved for publication. This version includes proposed legal bases, provider retention information and transfer safeguards. The remaining necessity/balancing, contract, Gravatar-transfer and live-configuration checks must be completed before publication. Describing a prepared feature does not mean that it has been activated.

## Contact

This personal blog is operated by {{ site.author.name }}, who is responsible for the processing described here. For privacy questions or requests concerning your information, contact [{{ site.email }}](mailto:{{ site.email }}).

If you email me, I process your address, message and any details you provide to answer the request. Please include only information needed for that purpose. Messages are kept while needed to handle the matter, meet an applicable legal requirement or establish or defend a legal claim; they are not used to subscribe you to marketing.

## Purposes and proposed legal bases

The proposed basis for the following purposes is Article 6(1)(f) GDPR, with these specific legitimate interests:

- **Delivery and troubleshooting:** making the blog available, maintaining reliability and identifying broken links from request statistics.
- **Abuse prevention:** protecting the website and comment service from automated submissions, excessive requests and misuse of the GitHub integration.
- **Public discussion:** receiving, moderating and publishing comments, with their context available to later readers. Public GitHub review is a separate disclosure from publication in the blog, as explained below.
- **Ordinary correspondence:** answering questions and resolving issues raised by readers.

Handling requests made under data-protection law also involves legal obligations, for which Article 6(1)(c) GDPR is the proposed basis where applicable.

**Review note:** a legitimate interest alone is not sufficient. Necessity, less intrusive alternatives and the effects on individuals must be assessed before relying on Article 6(1)(f). For direct Gravatar images and historical external embeds, consistent presentation and preservation of article examples are the proposed interests, but their necessity and balancing remain to be confirmed. Providing an email address or submitting a comment is not blanket consent for these other processing activities. See the [EDPB's legitimate-interest guidance](https://www.edpb.europa.eu/documents/guideline/guidelines-12024-on-processing-of-personal-data-based-on-article-61f-gdpr_en).

## Website delivery and security

Cloudflare provides delivery and security services for this website. During the hosting transition, GitHub Pages remains the origin; Cloudflare Workers is the prepared replacement. When your browser requests a page or file, the services handling that request receive connection information such as your IP address, the requested URL, browser information and request time. Static pages do not mean that no personal data is processed.

Cloudflare also processes request information to protect the website from abuse. When the replacement comment service is enabled, it uses the visitor's IP address for rate limiting, but does not add that address to the public comment record. Hosting and security logs are separate from the comment files.

[GitHub Pages records visitors' IP addresses for security purposes](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages#data-collection), including visits made without a GitHub account. Cloudflare's delivery processing and GitHub's origin processing must not be confused with the public comment records.

See [Cloudflare's privacy policy](https://www.cloudflare.com/privacypolicy/) and the [GitHub privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement) for information about their services.

## Usage and performance statistics

The prepared configuration disables Cloudflare Web Analytics' browser beacon (Real User Monitoring, or RUM) for all visitors. This replaces the earlier plan to include EU visitors in browser-based analytics. No replacement browser analytics script or analytics consent dialog is included in this version of the website.

**This is a prepared change, not a statement that the live Cloudflare configuration has already been changed.** Before publication, the applied setting and the absence of the browser beacon must be verified on the actual website.

Cloudflare's ordinary website-delivery and security processing described above remains separate. Its server-side summaries can show information such as request counts, transferred data and security events without an additional analytics script in your browser. Disabling RUM does not stop that processing, delete previously collected analytics data or mean that server-side processing is anonymous. No additional analytics logging, visitor identifiers or profiling are introduced by this change. See [Cloudflare's server-side Analytics documentation](https://developers.cloudflare.com/analytics/account-and-zone-analytics/zone-analytics/).

## Comments and the public GitHub repository

Existing comments remain visible. New comment submission is currently unavailable during the migration. The following describes the prepared replacement, which will apply when it is enabled.

A comment requires a display name and message. A website and an email address are optional. If provided, your email address is sent to the Cloudflare-hosted comment service and converted to a Gravatar hash there, not in the browser. It is not used to send messages or subscribe you to a mailing list.

After validation and the anti-abuse checks, the service writes the display name, message, optional website, email hash, timestamp and submission identifier to a branch in this website's [public GitHub repository](https://github.com/thoemmi/thomasfreudenberg.com), then creates a pull request for review.

**These details are public on GitHub before the comment is approved for display in the blog.** Only approved comments appear in the blog. Rejecting a comment or closing its pull request does not make the GitHub submission private.

A failed submission response can still leave a public file if writing it succeeded before a later step failed. Do not submit confidential information or another person's private information.

The application does not put the raw email address, IP address or Turnstile token into the comment file or pull request. A hash is not anonymous: it can link activity across sites, and someone who guesses an email address can compare its hash. Historical comments may use an older hash format.

The form keeps its retry identifier and entered values only in the current page's memory, not in local or session storage. The identifier prevents accidental repeat submissions; it does not make a comment private.

Comment files have no automatic expiry; they remain part of the discussion and its context. Closing or rejecting a pull request is a moderation decision, not automatic deletion of the public submission. Removing a comment from the current website does not automatically erase its Git history, pull request, forks, caches or other copies.

Contact the address above for correction or removal, ideally with the article/comment or pull-request URL. Requests are assessed under the applicable law, including any relevant expression/information or legal-claim grounds for retention. Public copies are not a reason to disregard a valid erasure request: where erasure is required, appropriate steps must also be taken for records and copies under my control. I cannot promise deletion of every independently held copy.

## Gravatar avatars

Comment avatars, including generic default images, are loaded directly from Gravatar, a service operated by Automattic. Your browser therefore sends Gravatar your IP address and normal request information when those images are loaded. The avatar URL contains the email hash when one is present; the raw email address is not included in that URL. Choosing not to provide an email address gives you the default avatar, but does not prevent the browser from contacting Gravatar.

See [Gravatar's data-privacy information](https://support.gravatar.com/privacy-and-security/data-privacy/) and [Automattic's privacy policy](https://automattic.com/privacy/).

## Cloudflare Turnstile

Turnstile is prepared to protect comment submission from automated abuse. It is not loaded by the default configuration while its real site key is absent. When enabled, its script and security widget load only after you try to submit a comment whose fields pass the browser's checks, not merely when you read an article or write an unsent draft. Submission waits for a successful security check. A failed check does not erase your draft or publish a comment; you can try submitting again.

Cloudflare's [Turnstile privacy addendum](https://www.cloudflare.com/turnstile-privacy-policy/) describes signals including the IP address, TLS fingerprint and browser User-Agent. Cloudflare uses these signals to detect bots and also to improve Turnstile's detection capabilities. The comment service verifies the resulting token with Cloudflare before creating a GitHub submission; the token is not published with the comment.

Cloudflare describes two roles: processing on behalf of the website for protection, and processing as a controller for improving its detection service. Delayed loading limits passive requests; it does not by itself establish a legal basis for either role. The separate requirements for storing or accessing information on a device under [Section 25 TDDDG](https://www.gesetze-im-internet.de/ttdsg/__25.html) also need assessment before activation. A click on Submit is not automatically a declaration of consent.

## Other external resources

In this prepared version, Font Awesome stylesheets and fonts are served from this website, not from jsDelivr or another external font provider. The old Google helper script on the error page has also been removed. These are local migration changes, not a claim that the live website has already been updated.

Some articles still embed GitHub Gists, a GitHub-hosted emoji image or historical images from other websites. Your browser contacts those providers when the resources are loaded, not only when you follow a link. They receive connection and request information. These changes do not remove those resources or the Gravatar requests described above. See the GitHub statement linked above and the policies of the respective image hosts.

## Retention of technical data

Public comments, short rate-limit counting windows and providers' technical logs have different purposes and lifetimes. A rate-limit window is not a deletion promise for all request information. This application does not create an additional persistent visitor log or put raw email addresses, IPs or security tokens into public comment files.

- **Cloudflare:** its [retention policy](https://www.cloudflare.com/privacypolicy/) considers the processing purpose, data sensitivity, security risks, less data-intensive alternatives and legal or contractual requirements. The HTTP analytics available for this zone have a 31-day lookback at the time of review. That describes the available view, not a maximum lifetime for every underlying record. Turnstile's [seven-day Free-plan analytics view](https://developers.cloudflare.com/turnstile/plans/) likewise does not establish deletion of all bot-detection signals after seven days.
- **GitHub:** its [privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement#security-and-retention) ties retention to service purposes, legal duties, disputes and enforcing agreements. It does not give a fixed deletion period for all GitHub Pages security logs. These provider records are separate from public repository history.
- **Gravatar/Automattic:** its [retention policy](https://automattic.com/privacy/) generally limits retention to the purposes of processing and legal requirements. Its approximately 30-day example concerns web-server logs for Automattic's websites; it is not a guarantee that every Gravatar-related record expires after exactly 30 days.

**Configuration check before publication:** the future production Worker does not yet exist. Any enabled Workers Logs, sampling, export destinations and their effective retention must be checked at deployment. Neither the absence of application logging statements nor an analytics lookback proves that provider logging is disabled. No new log collection is enabled by this privacy-page update.

## Providers and international processing

These services can process information in the United States and other countries outside the EEA. An EU contracting entity does not mean EU-only processing. An adequacy decision applies only to a covered recipient and transfer; it is not approval of every service offered by a corporate group.

**Cloudflare, Inc.:** Cloudflare processes covered customer data as a processor under its [Data Processing Addendum](https://www.cloudflare.com/cloudflare-customer-dpa/), which the published [Self-Serve Agreement](https://www.cloudflare.com/terms/) incorporates where applicable. Cloudflare participates in the EU–US Data Privacy Framework and its published terms provide standard contractual clauses for relevant transfers and fallback situations. This does not replace the separate Turnstile-controller role explained above or verify the specific account's contractual history.

**GitHub:** its privacy statement identifies GitHub, Inc. or GitHub B.V. as controllers for processing covered by that statement, and describes EU–US Data Privacy Framework participation and standard contractual clauses. GitHub receives the public repository records and, while Pages remains the origin, security-related request data. This personal public repository is not described here as covered by an enterprise customer DPA that has not been verified.

**Gravatar/Automattic:** Gravatar refers to Automattic's privacy policy. That policy identifies Aut O'Mattic A8C Ireland Ltd. for users in Europe and Automattic Inc. for certain additional processing, and describes contractual safeguards for international transfers. [Automattic's terms](https://automattic.com/tos/) expressly include Gravatar and visitors to other websites using its services. **The recipient, role and transfer safeguards for passive avatar requests remain a review item**, including requests from readers without an account. The published terms do not explicitly assign that particular processing or establish that this blog must conclude a separate processor agreement. The [Automattic DPF entry](https://www.dataprivacyframework.gov/participant/4709) checked for this draft names WordPress VIP/Parse.ly data; it does not establish Gravatar coverage for these requests.

You can ask at the contact address above which transfer safeguards apply and how to obtain a copy. Providers' own processing and contact channels are also described in their linked privacy notices.

## Your rights and how to make a request

Under the GDPR, subject to its conditions, you can request access and a copy of your personal data, correction of inaccurate or incomplete data, erasure, or restriction of processing. Data portability applies to data you provided where automated processing is based on consent or a contract; it is not a general export entitlement for every legitimate-interest activity. Where consent is the basis, it can be withdrawn for the future without making earlier lawful processing unlawful. See the [European Commission's explanation of your rights](https://commission.europa.eu/law/law-topic/data-protection/information-individuals_en).

**Right to object:** where processing relies on Article 6(1)(f) GDPR, you may object for reasons relating to your situation. That processing must stop unless overriding compelling grounds can be demonstrated, or it is needed for establishing, exercising or defending legal claims. This is separate from merely asking for a comment edit.

Email the contact address above and identify the relevant record or URL where possible. Only information reasonably needed to locate the data and verify the request should be supplied. Requests are handled without undue delay, normally within one month; if a lawful extension is needed because of complexity or the number of requests, you will be told within that first month. See the [EDPB's request-handling guidance](https://www.edpb.europa.eu/sme/be-compliant/respect-individuals-rights_en).

You can also complain to a data-protection supervisory authority, especially in the country of your usual residence, workplace or the alleged infringement, without first contacting me. The [EDPB lists the European supervisory authorities](https://www.edpb.europa.eu/about-edpb/about-edpb/members_en).
