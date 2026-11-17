/**
 * Result shape of the learning, worksheet and profile Server Actions
 * (`lib/actions/{problems,learn,practice,profile,worksheet}.ts`) and of
 * `auth-actions.ts`.
 *
 * It lives outside the `'use server'` modules so client components, tests and
 * other actions can import it without importing an action module.
 */
export interface ActionResult<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
  /** Machine-readable failure reason, for callers that show a translated message */
  code?: string;
}
