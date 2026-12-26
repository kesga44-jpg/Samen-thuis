# Companion API — implementation contract (draft)

Companion OS is an independent device, not a household member. No household key, personal session or service-role key may be transferred to it. Supabase A only.

## Protocol
- Owner registers a device public encryption key and selects scopes; device credentials are independent, revocable and expire.
- An unlocked Samen Thuis client projects explicitly shared fields, encrypts separately for each device and publishes a revisioned snapshot. Server stores ciphertext only.
- Device polls its own snapshot using its credential and last revision. No direct household_state access.
- Initial scopes: planning (explicitly shared events), groceries (id, label, checked), chores (id, occurrence date, status), meals (date, title, type), stock (explicitly shared item, amount, unit). Trips and freezer require explicit field contracts. Finance and personal data excluded initially.
- Writes are disabled until a separately tested command queue supports stable operation IDs, expected revisions, explicit set operations, source-side authorization and acknowledgements.
- Revocation prevents future retrieval; it cannot erase previously decrypted data.
- Availability depends on an authorized unlocked source client publishing changes. Never represent a stale projection as current.

## Acceptance
Device isolation, household isolation, expiry, revocation, scope enforcement, ciphertext-only backend, revision conflicts, replay resistance, source-client account switching, safe offline behavior, no regression to household sync. Production deployment only after tests pass.

Status: contract only; endpoints and clients not yet implemented.
