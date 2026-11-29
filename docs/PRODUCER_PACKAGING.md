# Producer packaging plans and automatic seals

This update changes the website and its local frontend server. It does not deploy a contract, migrate records, reset the chain, or change existing package seals.

## Producer decides the packaging

In **Producer → Batches**, the registration form's **Quantity & origin** step now includes a packaging plan. Choose a package type, size, unit, and count. Add another size if needed.

Example: a 15 kg honey batch can use **30 jars × 500 g**, or **20 jars × 500 g + 5 jars × 1 kg**. Sizes and counts must equal the batch total exactly. There may be at most 100 packages, in at most 20 size groups. Kilograms and litres support gram/millilitre precision; items must be whole numbers. Changing the batch's unit clears the proposed sizes to prevent an accidental conversion.

The plan is final when the batch is registered. For new batches, it is part of the producer's IPFS metadata whose reference is recorded in the producer's blockchain transaction. The certifier sees the plan during review and certification. The packager follows the plan rather than entering alternative quantities.

For an **existing unfinished batch**, use **Packaging plan for an existing batch** at the bottom of the producer workspace. The owning active producer signs the plan in MetaMask. This is a message signature, not a gas payment. The server checks the signature, registry, network, ownership, active producer role, quantities, and packing status before saving. A saved plan cannot be replaced. Other workspaces load it with **Refresh records**.

These older-batch plans are saved under `frontend/server/data/packaging-plans/`. They survive frontend restart. Back up that folder along with `backend/data/`; do not delete it. When packages are recorded, the signed plan is also included in the IPFS packing evidence linked by the blockchain. The signature is checked again when the website reads it. Before packing, the saved plan is a signed local-server record, not a blockchain transaction.

If a final plan contains a mistake, do not silently substitute a different arrangement. Stop and resolve the batch with the certification organisation. Plan revisions and repacking are not added by this update.

## Generated seals

Example: **P012-HON-B0042-003**

| Part | Meaning |
| --- | --- |
| P012 | The producer wallet's stakeholder registration number in this registry |
| HON | Honey; COF means coffee and DAT means dates |
| B0042 | Batch 42, linking the packages to their certification |
| 003 | The third package in the producer's plan |

The producer reference comes from immutable blockchain registration order, including inactive stakeholders. It is not recalculated from a filtered list of active producers. Package sequence follows the plan's group order. Seals are unique within the selected registry; QR links also identify the registry. A new registry may reuse the same human-readable seal text, so preserve the complete QR link.

Packing shows a read-only seal preview. The application checks for an existing identical seal before submission; the contract also rejects duplicates. **Print labels only after Record packages succeeds.** Existing recorded seals remain unchanged. Transporters and retailers must still enter or scan the seal they physically observe; it is not filled in as the expected answer.

## Correct workflow and dashboard counts

The connection area shows the active contract version. The update follows its actual rules:

| Workflow | Order |
| --- | --- |
| Controlled, V3 | Register → facility receipt → inspection approval → certificate → packing → release |
| Controlled, V4 | Register → preliminary inspection approval → facility receipt → packing → final certificate → release |
| Standard | Register → inspection approval → certificate → producer packing → release |

Packager assignment is performed by the certifier before controlled facility receipt. Inspection approval and the final certificate are distinct in V4. Packaging is not a substitute for certification, and V4 release remains blocked until a final valid certificate exists.

The installed deployment inspected while preparing this update identifies itself as **V3**, despite the newer V4-capable interface. No automatic upgrade is performed. On V3, the receipt card is therefore called **Assigned goods to receive**; on V4 it is **Approved goods to receive**. Counts use the active workflow, selected wallet's assignments, latest review, receipt, package, certificate and hold status. Counts update after confirmed transactions or **Refresh records**. The card opens the relevant batch/package selector.

## Enforcement and limits

The website validates and follows producer-selected package sizes, verifies signed older-batch plans, and compares recorded quantities with the plan during final certification and consumer verification. A mismatch blocks certification through this interface and shows a consumer warning. The existing smart contract enforces roles, batch totals, unique seals and custody rules; it **does not independently enforce the producer's chosen size distribution**. A custom client could bypass website restrictions. Full contract-level plan enforcement requires a separate contract change and migration design.

An unavailable IPFS plan is not silently replaced with an editable packager plan. Refresh or restore the storage service. Previously packed batches without plans remain readable with their historical quantities and seals.

The update also preserves package-by-package transport, QR verification, conditions history, physical receipt checks and existing permissions. There is no new sensor gateway or claim of automatic physical inspection.

## Validation

Tests use isolated persistent local chains and a controlled Pinata transport, not the user's deployment or account credentials. The update includes V3 and V4 browser scenarios, standard and controlled packing, changing queue counts, mixed-unit producer drafts, signed plan persistence and rejection cases, individual package delivery, QR contents, DOM IDs, mobile overflow and JavaScript syntax checks. See the included validation report for the final results. QR file contents are checked; saving a browser download to the operating system and real camera hardware are not claimed as tested.
