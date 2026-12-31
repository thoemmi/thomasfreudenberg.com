# thomasfreudenberg.com

Personal blog built with Jekyll and Minimal Mistakes. Cloudflare serves static files and runs a TypeScript Worker for comments and avatars.

GitHub Pages (`gh-pages`) is still live. The [preview](https://thomasfreudenberg-com-preview.thomasfreudenberg-redirects.workers.dev/) runs on Cloudflare. Keep Pages available as the fallback and follow the [release and rollback instructions](docs/dns-cutover.md) before switching traffic. The legacy `master` branch is not the site source.

## Local development

Open the project in its [Dev Container](.devcontainer/devcontainer.json). It installs the locked Ruby and Node dependencies automatically. Run all commands below inside the container.

- **Full site:** `npm run dev:worker` builds Jekyll and starts local Wrangler at <http://localhost:8787>. Run `npm run build` in another terminal after content changes.
- **Editing posts:** `JEKYLL_ENV=production bundle exec jekyll serve --host 0.0.0.0 --port 4000 --force_polling` serves the site at <http://localhost:4000> without Worker endpoints. Production mode keeps comments visible.
- **Build only:** `npm run build` generates `_site`. Never edit or commit this directory.

Matching files are served directly, except for `/api/comments`, `/avatars` and `/avatars/*`. [Static headers](_headers) supply the HTML content type for legacy ASPX redirects. [The internal rewrite](_redirects) keeps `/404.html` accessible with status 200 while missing paths return the same page with status 404.

Font Awesome Free is [vendored locally](assets/vendor/fontawesome/7.3.1/). On upgrades, verify the [npm archive](https://registry.npmjs.org/@fortawesome/fontawesome-free/-/fontawesome-free-7.3.1.tgz) against the registry integrity, keep its CSS, fonts, license and attribution together, and update the paths and tests. Compare [the head override](_includes/head.html) with the upstream include when updating Minimal Mistakes.

## Validation

Run the same checks as [Validate](.github/workflows/validate.yml) on pull requests:

```shell
npm test
npm run check:worker
```

These check Markdown, tooling, workflows, TypeScript, the production build, internal links, assets, search, comments, metadata, legacy redirects and Worker behavior. The final Wrangler dry run bundles the Worker without uploading it. No cloud credentials are required. The workflow also rejects lockfile drift.

The [reference files](tests/fixtures/baseline/) capture the GitHub Pages URLs, redirects, feed and sitemap from August 8, 2026. Review intentional URL changes against those files and [retired paths](tests/retired-paths.txt); do not regenerate expectations from a failing build.

## Comments

Submitting the form creates a **public GitHub pull request**, not a published comment. Review the single YAML file under `_data/comments/<slug>/` before merging. Closing a PR does not erase its contents. Email is optional; the record contains a SHA-256 hash when supplied, never the address or Turnstile token. The Worker proxies Gravatar requests and caches successful images for a day.

The Worker checks the origin, article and input, limits eligible attempts to five per IP per minute per Cloudflare location, then verifies Turnstile before contacting GitHub. Retrying unchanged text in the same page reuses the submission ID. The [custom provider](_includes/comments-providers/custom.html) sorts comments by date and checks the rendered Markdown before using the theme's comment include.

Local tests use dummy challenges and mocked GitHub responses. Without a public `TURNSTILE_SITE_KEY`, the form cannot submit. Use only the ignored `.dev.vars` (mode `0600`) for local bindings. Real credentials can create public PRs and are not needed for tests.

### Worker credentials

Use the `JekyllBlogComments` GitHub App installed only on this repository, with Contents and Pull requests read/write and Metadata read. Configure each Worker separately:

- `GITHUB_APP_CLIENT_ID`, `GITHUB_APP_INSTALLATION_ID` and `GITHUB_APP_PRIVATE_KEY` (unencrypted PKCS#8 PEM with real line breaks, supplied as a secret).
- `GITHUB_OWNER`, `GITHUB_REPOSITORY` and `GITHUB_BASE_BRANCH`: preview targets `gh-pages`, production targets `main`.
- `TURNSTILE_SECRET_KEY` and `TURNSTILE_HOSTNAME` from the [matching widget](infra/README.md#handoff-and-ownership). Only the public site key belongs in the build.

For rotation, create a second App key, back it up in 1Password and verify its fingerprint. Stage the new version with Wrangler's versioned upload, check all eight bindings and confirm traffic has not changed. After an approved deployment, verify authentication before retiring the old key. Keep it through the rollback period. Never pass private keys in command arguments or logs.

## Preview

[Wrangler](wrangler.jsonc) targets `thomasfreudenberg-com-preview` on workers.dev. When needed, sign in with `npx wrangler login --device --scopes account:read user:read workers_scripts:write`. Build with the preview widget's public site key. After an approved deployment, check the exact uploaded build **without rebuilding** (the feed timestamp changes):

```shell
npm run test:preview -- https://thomasfreudenberg-com-preview.thomasfreudenberg-redirects.workers.dev
```

This compares deployed files and checks routing, 404s, search, headers, avatars and caching. Append `--avatars-only` for an avatar check against a build containing the same comments.

## Website deployment

[Deploy website](.github/workflows/deploy.yml) runs only on pushes to `main` with the repository variable `WEBSITE_DEPLOYMENT_ENABLED=true`. For the first release, follow the [approval order](docs/dns-cutover.md#prepare-the-release-before-the-window): enable before the approved squash merge, inspect the resulting artifact, then approve the private Worker deployment separately. Switching traffic is a separate decision.

- Set the repository variable `TURNSTILE_SITE_KEY` to Pulumi's public `productionTurnstileSiteKey`. The build runs before the protected job and cannot use its environment variables.
- The build validates the site, bundles the [production Worker](wrangler.production.jsonc) and packages both into one artifact. The deployment job verifies the digest and publishes without rebuilding. If the artifact expires after one day, rerun the full workflow.
- Restrict the `production` environment to `main`, require approval by `thoemmi` and disable administrator bypass. Set `CLOUDFLARE_ACCOUNT_ID` as an environment variable and `CLOUDFLARE_API_TOKEN` as its only secret.
- Rotate `github-actions-thomasfreudenberg-com-production` before March 24, 2027. Keep Editor access limited to `thomasfreudenberg-com`. Use the hidden prompt: `gh secret set CLOUDFLARE_API_TOKEN --repo thoemmi/thomasfreudenberg.com --env production`. Do not reuse the infrastructure token.

Wrangler publishes code and assets, preserving existing Worker secrets. [Pulumi](infra/README.md) manages infrastructure separately; normal posts and comments never run it. Before switching traffic, verify logging, tracing and retention against the [privacy statement](_pages/privacy.md).
