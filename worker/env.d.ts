// Runtime and ASSETS binding types are generated from wrangler.jsonc before typechecking.
declare namespace Cloudflare {
  interface Env {
    // These bindings remain optional until the comment integration is provisioned.
    TURNSTILE_SECRET_KEY?: string;
    TURNSTILE_HOSTNAME?: string;
    GITHUB_APP_CLIENT_ID?: string;
    GITHUB_APP_PRIVATE_KEY?: string;
    GITHUB_APP_INSTALLATION_ID?: string;
    GITHUB_OWNER?: string;
    GITHUB_REPOSITORY?: string;
    GITHUB_BASE_BRANCH?: string;
  }
}
