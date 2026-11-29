# Products and organisation packing

## Scope

This version supports coffee, honey and dates. Coffee/dates accept kg or item counts; honey also accepts litres. The chain stores whole grams, millilitres or items. All packages use their batch's unit and must sum exactly to its quantity. Other goods are future extensions.

The visible Farmer workspace is now Producer. Existing FARMER_ROLE and route identifiers remain for compatibility. Product fields include category, variety/floral source, production date/location, declared origin, product details and production evidence. Declared Hadramout origin is not automatically protected-GI certification.

Supplier inputs are optional for production without external inputs, but production evidence notes are required. Explain why inputs are absent. Referenced inputs must exist in the current registry, belong to the producer and pass review. Empty input lists do not remove inspection requirements. Documents use the existing Pinata service.

## Roles

Admin registers participants; it does not automatically have operational permissions. The organisation's Packager must use a separate wallet from the producer, certifier, transporter and retailer for that batch. Admin grants PACKAGER_ROLE and Certifier assigns the packager per controlled batch. All signing accounts need local test ETH.

Existing demonstration accounts normally use #2 Producer, #3 Certifier, #4 Transporter and #5 Retailer. An unused local account such as #6 can become Packager. Verify Admin records: a MetaMask account name is not a permission. Never put private keys or Pinata tokens into forms or evidence.

## Controlled honey walkthrough

Use clearly labelled demonstration evidence when practising.

1. **Admin → Stakeholders:** register the organisation staff wallet as Packager. Ensure other participants are active in the current registry.
2. **Producer → Batches:** choose Honey, 10 L, Controlled organisation packing. Complete the fields, use a non-future production date and provide production evidence. Register and confirm in MetaMask. Note the batch ID. Supplier inputs, if needed, must already have been recorded for this producer.
3. **Producer → Assign logistics:** assign its transporter and retailer before packing release. Only the owning producer can do this.
4. **Certifier → Compliance:** select the batch, choose the organisation Packager and confirm assignment.
5. **Packager → Assigned Batches:** physically receive the goods at the organisation facility. Record 10 L and facility/receipt evidence. Investigate mismatches instead of declaring them correct.
6. **Certifier → Compliance:** inspect the received goods, production evidence and linked inputs or their absence. Product hints cover relevant records; honey includes floral-source claims and extraction/test evidence. Complete all review checks and notes, approve, then use **Prepare certificate**, attach evidence and issue it.
7. **Packager → Packaging:** keep the inspected goods under controlled custody. Enter one package per line, for example:

   ```text
   5 | HAD-HONEY-001
   5 | HAD-HONEY-002
   ```

   These represent two 5 L packages. Seals use uppercase letters, digits and hyphens. Record evidence and the custody declaration. Click **Record packages**, then **Confirm release to transporter**. Physically attach matching seals and note the generated package IDs.
8. **Transporter → Shipments:** choose Collected. Physically check the goods. Enter observed package IDs and seals in recorded order, for example `PKG-001 | HAD-HONEY-001` on each line, the 10 L total and inspection declaration. Confirm collection. Record later checkpoints and Delivered as appropriate. Temperature/humidity are manual declarations; no sensor gateway is connected.
9. **Retailer → Received Batches:** inspect the same packages, seals and quantity. Enter the observed manifest, 10 L, outlet and inspection declaration, then confirm receipt.
10. **Consumer / QR:** inspect the batch or package QR preview: product, quantity, certificate, packing route, seals and signed history. Local QR links require access to this same local project. Public hosting is a separate step.

Package IDs above are examples; use those generated for your batch.

## Standard route

Select Standard at registration. An independent certifier reviews and certifies the batch. The owning Producer records packing under Batches and releases it. No organisation facility receipt or Packager assignment is required. Seals are optional; empty seals are shown as unsealed standard packages. Transporter and retailer still check the manifest. The assurance route is fixed at registration.

## Discrepancies and limits

Use **Report a discrepancy** in Producer, Packager, Transporter or Retailer when packages, seals or quantity do not match. Do not sign a successful handover. This records evidence and places the batch on hold, blocking release, collection, later movement and receipt. Consumer verification shows the hold even with a valid certificate.

The responsible Certifier investigates and records evidence to clear the hold or permanently cancel the batch. Clearing does not change the manifest or fix mismatched goods. Cancellation remains visible. Repacking, replacement seals, splitting/merging, partial shipments and wastage adjustments are not supported. A new packing operation needs a separate appropriately inspected batch.

The blockchain fixes product quantity/route, permits one packing record, requires exact package totals, enforces unique controlled seals and matching handovers, and preserves certificate/event history. It records signed declarations. Physical inspection, tamper-evident sealing and honest staff remain necessary. It cannot alone detect substitution or copied labels. Standard and Controlled are project assurance routes, not accreditation claims. Several competing certification organisations/branches are not separately modelled in this version.

## New and extended files

| File | Purpose |
| --- | --- |
| backend/contracts/AgriChainRegistryV2.sol | Products, Packager permissions, packages, checked handovers and holds. |
| backend/contracts/AgriChainRegistry.sol | Original contract retained for earlier records. |
| backend/scripts/compile-products.js | Compiles V2 using existing dependencies. |
| scripts/upgrade-products.cjs | Backup, resumable deployment, active-role copying and old-registry archive. |
| frontend/js/products.js | Product forms, Packager views, manifests, assurance and package QR. |
| frontend/js/registries.js | Active/archive selector and unknown-contract rejection. |
| frontend/js/live.js | Wallet, permissions, transactions and shared state. |
| frontend/js/review.js | Explorer with product units and decoded events. |
| frontend/server/storage.cjs | Additional IPFS metadata fields; JWT remains server-side. |
| backend/test/products.test.js | Permissions, validation and lifecycle tests. |
| frontend/tests/products-flow.cjs | Isolated real-chain browser tests with a controlled IPFS fixture. |
| backend/test/upgrade-products.cjs | Upgrade/restart checks; run only in an isolated copy without a data folder. |
