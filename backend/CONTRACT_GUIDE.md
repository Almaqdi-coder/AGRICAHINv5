# Contract and integration guide

## Units and enums

All IDs are numeric and start at 1. Format them as `BATCH-001` etc. only in the UI. Scope records/caches by chain ID and contract address. Timestamps are Unix seconds. The contract supplies creation timestamps itself.

| Field | Representation |
|---|---|
| Batch weight | Grams: 200 kg → 200000 |
| Input quantity | Positive integer, in its selected Unit |
| Unit | 0 Gram, 1 Millilitre, 2 Count |
| Input compliance | 0 Pending, 1 Compliant, 2 NonCompliant |
| Review decision | 0 ChangesRequested, 1 Approved |
| Certificate type | 0 Organic, 1 QualityAssurance, 2 OriginVerification |
| Custody | 0 Registered, 1 InTransit, 2 Delivered, 3 Received |
| Conditions temperature | Signed hundredths of °C: 24.6°C → 2460; bounds -5000 to 8000 |
| Conditions humidity | Hundredths of %: 68% → 6800; bounds 0 to 10000 |
| References | Non-empty, at most 200 UTF-8 bytes |

Each operational role is `keccak256("ROLE_NAME")`, using `SUPPLIER_ROLE`, `FARMER_ROLE`, `CERTIFIER_ROLE`, `TRANSPORTER_ROLE`, `RETAILER_ROLE`. Administrator control uses OpenZeppelin's `DEFAULT_ADMIN_ROLE`.

## Record lifecycle

Register stakeholders before assigning their operational roles. `registerStakeholder` grants an initial role; inherited `grantRole` is overridden to require an existing stakeholder and a supported operational role. Use `updateStakeholderProfile` to change its public profile reference. Role revocation and renunciation preserve previous records.

Inputs identify both supplier and recipient farmer. A farmer may reference only inputs addressed to that wallet. Input records describe agricultural input use; this version does not decrement stock, allocate quantities between batches, or prevent the same input declaration being referenced by multiple batches belonging to the same farmer. Inputs and batch metadata are immutable once created.

The owner assigns the transporter and retailer before collection. Collection requires valid current certification, the assigned transporter’s active role and the assigned retailer’s active role. Transit checkpoints and delivery require the active assigned transporter. Receipt requires the active assigned retailer and Delivered custody. Assignment becomes immutable after collection.

If an assigned wallet loses its role after collection, the associated write is blocked. The administrator can re-grant that wallet's role after resolving the issue, but this milestone does not implement reassignment for a lost or compromised wallet during transit. This limitation must be addressed before use beyond the academic workflow.

## Certification

Approval requires both checkboxes and all linked input declarations marked Compliant. A certifier cannot review or certify a batch owned by the same wallet, even if it holds both roles. Different wallets can still belong to the same organization; this check is not organizational identity verification.

Any authorized certifier may append a new review. These are trusted reviewers: a new review immediately makes an older certificate ineffective by changing the latest-review ID. Issuance requires that latest review to be approved and authored by the issuer. Issuing another certificate selects the new one as current, while retaining previous certificates.

Revoking a certificate sets a permanent flag on that certificate ID. A later approval does not restore it; a new explicit issuance creates a different certificate ID. Revocation requires the issuing wallet to still hold its certifier role. If the role was removed, the administrator must re-grant it before that issuer can revoke; no administrative certificate override is included.

Removing a certifier's role prevents future writes but does not automatically revoke its prior certificates. Certificate validity checks the current selected certificate, matching latest approved review, expiry and revocation. At exactly `expiresAt`, it is invalid.

Allow delivery/receipt after a certificate becomes invalid during transit, so physical custody history stays accurate. Always show certificate validity separately from custody in the consumer screen.

## Activity and reads

The contract stores input, batch, review, certificate and receipt records. It stores checkpoint count and current custody; full checkpoint details are emitted in `CheckpointRecorded` events. Query those logs from the deployment block to reconstruct the history. Every checkpoint includes the batch, sequence, actor, conditions, location reference and block timestamp.

Getters revert with `RecordNotFound` for missing record IDs; `isCertificateValid` returns false for missing certificates. A consumer does not need a signing account. Actual transaction hashes and block numbers come from transaction receipts, never fake frontend helpers.

## Frontend integration checklist for the next step

1. Keep the existing demo mode and localStorage separate from live registry data.
2. Read wallet address, chain ID and contract deployment before enabling writes.
3. Add recipient-farmer selection for supplier inputs and transporter/retailer assignment for batches.
4. Map input units, kilograms, dates and conditions to the integer contract units above.
5. Upload evidence/metadata before submitting a CID. The contract only enforces reference size; it cannot verify availability, CID semantics or document truth. A future client/service must validate the CID and upload outcome.
6. Show signature requested, transaction pending, confirmed and failed states. Commit live UI success only after a successful receipt.
7. Render custom contract errors in plain language. Hiding a button is not the permission boundary.
8. Use actual contract IDs from confirmed events; pre-reading the next ID is only appropriate for the controlled single-process local demo.
9. Query the same event history for all role dashboards. Scope farmer activity by recorded ownership.
10. Add chain/contract/batch context to verification URLs so consumers can read shared chain records.

No physical IoT ingestion, IPFS service or event indexing service is included yet. Exact personal data and secrets must not be put in public metadata; records here are public attestations.
