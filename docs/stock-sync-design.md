# Stock synchronization design

## Current limitation
Stock amounts are snapshots; grocery and meal markers live in separate sections. A three-way merge can collapse identical independent changes or merge markers without their matching stock changes.

## Proposed model
Use a baseline quantity and immutable stock events, with stable source IDs for grocery receipts and meal consumption and unique IDs for manual changes. A multi-product meal is one event with multiple deltas. Derive quantities from the baseline and accepted events. Corrections are compensating events, not deletion. Keep units explicit; reject mismatches. Do not silently clamp negative balances.

## Rollout gates
- Establish a shared baseline at a coordinated schema cutover; do not infer historical events from current quantities.
- Prevent old clients from overwriting the new representation; verify server enforcement before enabling writes.
- Keep event identity and all deltas in one atomic persisted unit. Source markers are derived or reconciled from accepted events.
- Identical event IDs and payloads merge once; differing payloads require explicit resolution. Distinct events must both survive. Reject or resolve negative combined balances without silently losing an event.
- Test offline replay, simultaneous writes, multi-product meals, manual corrections, unit changes, deletion, backup restore, and mixed client versions.
- Validate against a test household before any production migration. Keep existing data intact until migration and rollback are verified.

No production behavior changes in this proposal.