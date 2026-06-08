# Security Policy

We take security seriously. Thank you for helping keep SalesIQ and its users safe.

## Supported versions

| Version | Supported |
| ------- | --------- |
| 0.1.x   | ✅        |
| < 0.1   | ❌        |

Once we reach 1.0, the latest two minor versions will be supported.

## Reporting a vulnerability

**Please do not open a public GitHub issue for security vulnerabilities.**

Instead, email **info@salesiq.ch** with:

- A description of the issue and its potential impact.
- Steps to reproduce, ideally with a proof-of-concept.
- The affected version and your environment (self-hosted, SalesIQ Cloud, etc.).
- Your name and how you would like to be credited (optional).

If you prefer encrypted communication, request our PGP key in your initial email.

## Our commitment

- **Acknowledgement**: we will respond within 48 hours confirming receipt.
- **Triage**: we will provide an initial assessment within 7 days.
- **Fix timeline**: critical vulnerabilities are patched within 30 days, high within 60, medium within 90. Lower-severity issues are addressed in the regular release cycle.
- **Disclosure**: we coordinate disclosure with you. By default we publish a security advisory on GitHub after the fix is deployed, crediting you unless you prefer to remain anonymous.
- **No legal action**: we will not pursue legal action against researchers who follow this policy in good faith.

## Out of scope

The following are generally not considered vulnerabilities for the purposes of this policy:

- Issues that require physical access to a user's device.
- Self-XSS or attacks requiring the victim to paste content into developer tools.
- Missing security headers without a demonstrable exploit.
- Reports from automated scanners without a working proof-of-concept.
- Issues in dependencies that we cannot fix until upstream patches.

## Hardening already in place

For transparency, the following security measures have been audited and tested in this codebase (see [`tests/integration/`](tests/integration/) and [`tests/unit/`](tests/unit/)):

- AES-256-GCM encryption at rest for OAuth tokens, with fail-closed validation of the encryption key.
- HMAC-signed callback URLs with timing-safe comparison.
- Webhook signature verification (fail-closed on missing config).
- Prompt-injection defenses on all LLM input fields (control-char stripping, length caps, fake-header neutralization).
- Database-level race protection: advisory locks + atomic claims for cadence dispatch, unique constraints for deal creation, lease-based send locks.

Read the changelog under v0.1.0 for the full list of security fixes shipped in the initial release.

## Acknowledgements

We maintain a public list of security researchers who have responsibly disclosed issues in `docs/security/researchers.md` (created on first acknowledgement). Thank you for helping us keep SalesIQ safe.
