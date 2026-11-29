# Package tracking V3

The batch is the production and certification record. Each sealed package is an independently assigned and tracked shipment. A 15 kg batch can contain a 5 kg package for one shop and a 10 kg package for another, with different transporters.

## Before activation

This is a new contract on your existing saved local chain, not an in-place edit of the old contract. V1/V2 records stay at their original addresses. The website retains them through the archive selector in read-only mode. Complete any unfinished V2 shipments before activating V3. Existing inputs, batches and certificates are not copied into V3; register new input records and new batches for the new workflow. Do not recreate an old certificate as if it certified newly registered goods.

The activation script backs up the saved chain/configuration and copies currently active stakeholder roles and profiles, including Packager. Revoked roles remain revoked. The script uses the existing local administrator, checks the saved-chain file and deployment receipt, and maintains a resume journal. Re-running a completed activation does not redeploy. No private keys need to be entered or changed.

## New journey

1. **Supplier:** record inputs for the producer if applicable.
2. **Producer:** register the product, quantity/unit, supplier inputs or no-external-inputs declaration, requested assurance, certifier and optional photo.
3. **Controlled route:** certifier assigns an organisation packager; packager confirms physical facility receipt; certifier inspects, approves and issues the batch certificate. For the standard route, certification precedes producer packing.
4. **Packing owner:** enter package quantities and a unique physical seal for every package. Quantities must exactly equal the batch total. Both standard and controlled packages require seals. Record packages, then confirm release. No splitting or repacking is supported once recorded.
5. **Producer:** choose a package under **Assign each sealed package**, select its transporter and retailer, then confirm. Repeat for every package. Assignment can change only before collection. The transporter and retailer must differ and cannot be the assigned organisation packager.
6. **Transporter:** choose one assigned package. At collection, enter the seal actually observed and that package's quantity, confirm the physical check, and record location/conditions. Record checkpoints and delivery for that package. Other packages keep their own status.
7. **Retailer:** select the delivered package assigned to their wallet, enter its observed seal and quantity, check the declaration and confirm receipt.
8. **Consumer:** enter the printed seal number or follow its QR. See the package quantity, assigned parties, movement history and certificate linked through the batch.

Package IDs are internal permanent identifiers. Seal numbers are unique within the selected registry and are restricted to uppercase letters, digits and hyphens, up to 64 characters. QR links include the registry address, chain and seal, so archived registries cannot silently substitute records. Unknown seals show no successful verification.

## Problems and certificates

- An authorised participant can place a specific package on hold. Movement/receipt of that package stops; siblings remain unaffected.
- The batch's recorded reviewer can clear the hold after reinspection or permanently cancel the package. The decision and reason remain recorded. Clearing a hold does not replace the seal or reset custody.
- Revoke the batch certificate when the certification problem concerns the entire batch. Every linked package then fails current certificate validation. New collection is blocked.
- Expiry or revocation does not erase physical facts: delivery and receipt of already collected goods can still be recorded, while consumer verification continues to show that the certificate is invalid.
- Seal/quantity mismatch, duplicate seals, wrong wallets, repeated receipt, invalid quantities and the old batch shipment entry points are rejected by the V3 contract.

## QR labels

Retailer → QR Verification, or a package table's QR button, opens a large preview and a Download seal label action. The SVG label contains the seal, package ID, batch ID, quantity and QR.

The current app is local. A QR containing 127.0.0.1 opens on the hosting computer only. A customer phone requires the app to be hosted at an address that phone can access. This update does not publish the website or expose your local blockchain to the internet. Printing or copying a QR is not proof of physical authenticity: apply tamper-evident seals and perform the recorded handover checks.

## Interface changes

The 3D section is removed. Distinct farm photographs remain. Form controls have consistent sizing, label associations, required markers, number constraints and file-upload styling. Package quantity fields explicitly display the correct unit. The old batch assignment/shipment controls are hidden in V3; archived versions keep their historical display.

## Validation

Tests run on isolated development chains and simulated Pinata transport, never your saved chain. Contract tests cover independent delivery, permissions, seal/quantity checks, holds, revocation and disabled legacy paths. Upgrade tests cover interrupted activation, resume, role preservation, archive retention, idempotence and persistence across restart. Browser tests cover the new workflow and existing product workflows, mobile overflow, labels and DOM IDs.

The managed test browser cancels filesystem downloads, including a minimal text-file download. QR label generation, SVG parsing, seal text and the verification URL were checked directly through the download action; saving the file to the operating system could not be confirmed in that environment.

## Files

- `backend/contracts/AgriChainRegistryV3.sol`: certification and independent package custody rules.
- `backend/scripts/compile-packages.js`: reproducible V3 compilation with runtime-size checks.
- `scripts/upgrade-packages.cjs`: guarded, resumable activation on the saved chain.
- `frontend/js/package-tracking.js`: role-specific package forms, history, seal lookup and QR labels.
- `frontend/css/package-tracking.css`: consistent form layout and V3 presentation.
- `backend/test/packages.test.js` and `frontend/tests/packages-flow.cjs`: contract and browser workflow checks.
