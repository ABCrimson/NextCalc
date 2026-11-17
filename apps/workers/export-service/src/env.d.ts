/**
 * Secrets that `wrangler types` cannot see because they are provisioned with
 * `wrangler secret put` rather than declared in wrangler.jsonc. Declaration
 * merging adds them, as optional, to the generated `Cloudflare.Env`
 * (worker-configuration.d.ts).
 */
declare namespace Cloudflare {
  interface Env {
    /** HS256 secret shared with the export-token issuer. Unset disables private exports. */
    EXPORT_JWT_SECRET?: string;
    R2_ACCOUNT_ID?: string;
    R2_ACCESS_KEY_ID?: string;
    R2_SECRET_ACCESS_KEY?: string;
    R2_PRIVATE_BUCKET?: string;
    R2_PUBLIC_BASE_URL?: string;
  }
}
