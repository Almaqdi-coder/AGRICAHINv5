# Assurance V4 update

## What changes

Admin navigation and direct dashboard routes require the connected Admin wallet. Switching away from that wallet closes the Admin view and clears its stakeholder table. This is website access control, not blockchain confidentiality: public on-chain records can still be read independently.

Certifier navigation begins with Compliance. Continue to certificate preselects the reviewed batch. For controlled goods it stays unavailable until receipt and sealing are recorded. The final certificate form displays the sealed package manifest.

Consumer seal verification combines linked supplier inputs, producer registration, review, certification, packing and release with only the selected package's movements. A no-external-input declaration is shown when applicable. Other packages' delivery events are excluded.

Package collection and receipt use package IDs as the selection labels and do not display or prefill the expected seal beside the observation field. The transporter or retailer must read the physical seal. Seal numbers are not secrets: QR verification and blockchain records remain public. Blind entry reduces accidental confirmations; it is not proof against deliberate substitution.

## Controlled organisation packing

1. Producer registers goods and requests controlled assurance.
2. Certifier assigns an independent packager, inspects the goods/evidence and records preliminary approval.
3. Packager receives only approved goods, checks identity, quantity, condition and transfer seals, and confirms that they match. Stop and contact the certifier if there is any mismatch; do not confirm a false receipt.
4. Packager seals packages under organisational custody. Their quantities must total the batch quantity.
5. Certifier reviews the recorded manifest and issues the final certificate.
6. Packager releases the certified packages. The producer assigns each package's transporter and retailer; each package travels independently.

Before final certification, sealed packages are not shown as having a valid certificate. Release and collection remain blocked. Re-review before packing invalidates any previous receipt check and requires a new receipt. After packing, corrections use certificate revocation and package holds; immutable seals and quantities are not silently edited.

Prefer inspection at the organisation facility. For inspection at the producer's location, record temporary tamper-evident transfer seals and inspect them on arrival. This version records receipt evidence and matching declarations; it does not automatically authenticate a temporary physical seal or independently measure goods.

Standard producer packing keeps: review → certificate → producer packing → release. It does not claim organisational custody.

## Safe activation

This change requires a new immutable contract, V4. Your existing saved chain is retained. The upgrade backs it up, copies active stakeholder roles and keeps V3 and older records accessible in read-only archives. Existing inputs, batches and certificates are not copied into V4. Finish unfinished V3 shipments before activation. Do not duplicate existing goods as new certified goods.

After installing source files, run `npm.cmd run upgrade:assurance` from the project root while the saved chain is running. This command is resumable. No reset, import or old deployment command is needed. No new dependencies are added.

## Validation

Eight contract test groups cover workflow order, changed-review receipt invalidation, independent shipments, authorisation, seal checks, holds, revocation and immutable packages. Browser tests cover the controlled flow, compliance-first certification, blind seal fields, full provenance, Admin access and wallet switching, IoT observations, QR and mobile layout. Upgrade tests cover interrupted/resumed activation, preserved old records, active/revoked roles, idempotence and node restart.

QR SVG contents and preview were checked. The test browser cancels operating-system downloads, so saving a label needs checking in the normal browser. No real sensor gateway has been added; the IoT Monitor clearly labels transporter-entered observations.
