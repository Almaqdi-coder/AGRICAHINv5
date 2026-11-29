# AgriChain interface update

This update uses your existing deployed registry. No new contract, blockchain reset, data migration or Pinata setup is required.

## Manage role access

Connect the Admin wallet and open **Admin → Stakeholders**. Each previously granted operational role has its own **Deactivate** or **Reactivate** button. Review the wallet, role and unfinished assignments in the dialog, acknowledge the impact, then confirm through MetaMask. Cancel makes no change.

Only the selected role changes. Other roles, registrations and historical records remain. Deactivation does not delete a stakeholder or automatically revoke its certificates. Removing a role can block that participant's next action on an unfinished batch. Reactivation restores a previously granted role. Default administrator transfer is deliberately outside this interface.

## Easier batch registration

Choose the product, quantity unit and assurance route. Enter a number only for quantity; the unit is selected separately. Choose linked supplier inputs using checkboxes; only inputs belonging to the connected producer appear. If none apply, explain why in production evidence. Complete the required product and evidence descriptions using actual information.

Batch selectors replace manually entered batch IDs in logistics assignment, certification, transport and receipt. Transporter, retailer and packager selectors show the batches assigned to the connected wallet. Producer packing only offers the producer's Standard batches. A next-action note explains the selected batch's progress.

## Package rows

Under **Packager → Packaging**, choose a controlled batch assigned to your wallet. Use **Add package** and enter quantity and seal in separate boxes. The running total must equal the full batch quantity. Use **Remove** to correct a row. Controlled seals are required and must match the physically attached seal. Do not reuse seal numbers.

For Standard packing, the producer opens **Record packaging** under Batches. Seal numbers are optional. The packaging fields use the batch's unit automatically. You no longer type `quantity | seal` lines.

At transport collection and retailer receipt, each package is listed separately. Physically check it, mark its checkbox and type the seal you actually observe. Expected IDs and seals help comparison, but observed seals are not automatically filled. Enter the measured total separately. Do not confirm a mismatch; use **Report a discrepancy**. Incorrect totals, missing fields and mismatched seals show messages at the affected field before submission.

Secondary tasks, such as reporting a discrepancy or resolving a hold, expand when needed. This keeps the main workflow visible without removing important operations.

## Product pictures and guidance

The homepage uses warm limestone, terracotta and palm-green colours with Hadramout-inspired imagery and small Arabic product labels. Product stories rotate between coffee, honey and dates. You can choose a product or pause rotation; reduced-motion settings are respected. The main working language remains English.

The interactive journey distinguishes Standard and Controlled packing, including facility receipt before controlled approval. Photos are illustrative generated assets, not evidence of a specific farm, batch or certification. All product images are served locally from frontend/assets.

## QR verification

Batch QR codes are larger on the retailer verification page. Package previews open a larger dialog and include **Download package QR**. SVG downloads remain sharp when enlarged. Quiet zones and black-on-white contrast are preserved. A QR link identifies a registry and record, not physical authenticity.

The links still use the local project address. Another phone cannot access your computer by opening its own 127.0.0.1. Public/shared hosting remains separate work.

## Removed from normal navigation

Demo mode links, sample-data buttons, demo import/export and the unconnected IoT sidebar are removed. Old `?mode=demo` bookmarks now open the live app. Browser demo storage is left untouched but is not loaded into live records. Hidden legacy support code remains where older renderers need it; the public app cannot switch into simulated mode.

Earlier blockchain records, consumer verification, transaction history, manual transport conditions and the blockchain explorer remain available. Earlier registry records stay read-only as before.

## Validation

The automated browser suite uses an isolated chain and controlled IPFS fixture. It checks all three product journeys, both packing routes, linked inputs, structured package/handover forms, field errors before transactions, exact totals, observed seal mismatches, role deactivation/reactivation/cancellation, non-admin restrictions, retained history, QR size/download, earlier registry viewing, dynamic DOM IDs and mobile overflow. Storage adapter checks cover uploads/downloads and keeping configuration secrets private. All application JavaScript is syntax checked.

The user's chain, participants and real Pinata documents are not used for these tests. The installer checks file hashes, backs up changes, preserves data/configuration and refuses unexpected local edits. No contract bytecode changes are included.

## Modern visual revision
The interface uses cool white surfaces, ocean teal accents, slate text, a light sidebar and consistent sans-serif typography. Yemen remains represented in the imagery, locations and product stories. The role, packaging and blockchain workflows are unchanged.
