---
permalink: /privacy/
layout: single
title: Privacy Statement
---

> Migration draft — not approved for publication. The technical data flows below have been updated for review. The applicable legal bases, provider retention periods and international-transfer arrangements still need to be confirmed before this statement is published.

## Contact

This personal blog is operated by {{ site.author.name }}. For privacy questions or requests concerning your information, contact [{{ site.email }}](mailto:{{ site.email }}).

## Website delivery and security

Cloudflare provides delivery and security services for this website. During the hosting transition, GitHub Pages remains the origin; Cloudflare Workers is the prepared replacement. When your browser requests a page or file, the services handling that request receive connection information such as your IP address, the requested URL, browser information and request time. Static pages do not mean that no personal data is processed.

Cloudflare also processes request information to protect the website from abuse. When the replacement comment service is enabled, it uses the visitor's IP address for rate limiting, but does not add that address to the public comment record. Hosting and security logs are separate from the comment files.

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

Comment files have no automatic expiry. Removing a comment from the current website does not automatically erase its Git history, pull request, forks, caches or other copies. Contact the address above if you want to request a correction or removal.

## Gravatar avatars

Comment avatars, including generic default images, are loaded directly from Gravatar, a service operated by Automattic. Your browser therefore sends Gravatar your IP address and normal request information when those images are loaded. The avatar URL contains the email hash when one is present; the raw email address is not included in that URL. Choosing not to provide an email address gives you the default avatar, but does not prevent the browser from contacting Gravatar.

See [Gravatar's data-privacy information](https://support.gravatar.com/privacy-and-security/data-privacy/) and [Automattic's privacy policy](https://automattic.com/privacy/).

## Cloudflare Turnstile

Turnstile is prepared to protect comment submission from automated abuse. It is not loaded by the default configuration while its real site key is absent. When enabled, its script and security widget load only after you try to submit a comment whose fields pass the browser's checks, not merely when you read an article or write an unsent draft. Submission waits for a successful security check. A failed check does not erase your draft or publish a comment; you can try submitting again.

Cloudflare's [Turnstile privacy addendum](https://www.cloudflare.com/turnstile-privacy-policy/) describes signals including the IP address, TLS fingerprint and browser User-Agent. Cloudflare uses these signals to detect bots and also to improve Turnstile's detection capabilities. The comment service verifies the resulting token with Cloudflare before creating a GitHub submission; the token is not published with the comment.

## Other external resources

In this prepared version, Font Awesome stylesheets and fonts are served from this website, not from jsDelivr or another external font provider. The old Google helper script on the error page has also been removed. These are local migration changes, not a claim that the live website has already been updated.

Some articles still embed GitHub Gists, a GitHub-hosted emoji image or historical images from other websites. Your browser contacts those providers when the resources are loaded, not only when you follow a link. They receive connection and request information. These changes do not remove those resources or the Gravatar requests described above. See the GitHub statement linked above and the policies of the respective image hosts.

## International processing and your requests

The providers named above operate internationally, including in the United States. This page does not promise processing exclusively within the EU. The applicable transfer arrangements must be confirmed as part of the publication review.

Depending on the applicable law, you may have rights to access, rectify or erase your personal data, restrict or object to processing, request data portability, and complain to the competent data-protection authority. Contact the address above to make a request. Public copies outside this website's control are not automatically removed when the current page changes.
