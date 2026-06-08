# Pipedrive (CRM sync)

Optional. SalesIQ ships with its own lightweight pipeline; the Pipedrive integration syncs deals one-way (SalesIQ → Pipedrive) for teams that use Pipedrive as their system of record.

## Setup

1. In Pipedrive, go to **Personal preferences → API** and copy your personal API token.
2. (Optional) Note your **company domain** — the subdomain before `.pipedrive.com`.
3. Set the integration in SalesIQ → **Settings → Integrations → Pipedrive**. Paste the API token; the company domain is auto-discovered.

## What gets synced

- Auto-created deals (when a prospect replies to a cadence) push to your default Pipedrive pipeline, first stage.
- Deal name, lead company, and the contact who replied are sent.
- Updates to deal stage in SalesIQ propagate to Pipedrive.

## What does NOT sync

- Pipedrive → SalesIQ direction is not implemented. Pipedrive remains the source of truth for closed-won; SalesIQ for the early-stage funnel.
- Custom fields are not mapped (yet — PR welcome).
- Contacts are not pushed as Pipedrive Persons; only deals are.

## Code reference

The Pipedrive client is implemented inline in route handlers under `src/app/api/leads/push-to-crm/` and `src/app/api/pipedrive/`. There is no `src/lib/pipedrive.ts` yet — this could be extracted as a contribution.

## Common issues

**Push fails with 401**
Token is wrong or expired. Personal API tokens don't expire by default but can be revoked. Regenerate in Pipedrive Personal preferences.

**Deal pushed but no stage assigned**
Default pipeline + first stage couldn't be resolved. Make sure your Pipedrive account has at least one pipeline with at least one stage.

## Related docs

- [Architecture: auto-deal creation](../../ARCHITECTURE.md#4-webhook-reply-detection--auto-deal-creation)
