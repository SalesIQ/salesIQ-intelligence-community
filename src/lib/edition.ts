/**
 * SalesIQ edition flag.
 *
 * The codebase is open-core: the same code runs as the paid SalesIQ Cloud and
 * as a self-hosted community edition. Billing and credit enforcement apply
 * ONLY to Cloud — self-hosters bring their own API keys and run unlimited.
 *
 * Set `SALESIQ_CLOUD=true` on the Cloud deployment. Anywhere else it is unset
 * and every credit check becomes a no-op.
 */
export function isCloud(): boolean {
  return process.env.SALESIQ_CLOUD === 'true'
}
