# Supplier links, batch photos and green workspaces

## Registering a new batch

1. The administrator registers the supplier, producer and other participants.
2. The supplier selects the receiving producer, records the supplied quantity with its unit and can attach a public supporting document. Honey options include bee colonies, supplemental feed, hive treatments and beehive equipment. The supplier shares the resulting INP code with the producer.
3. The producer connects their own wallet. They can select inputs supplied to that wallet or add their INP code. For each selected input, they declare the quantity used, in the input's original unit (grams, millilitres or items).
4. Alternatively, select **No external inputs used** and provide a short explanation. Do not create fictional supplier records. This exception can apply to any product where it accurately describes production.
5. Enter the finished batch quantity. Kilograms are the default for all three products. Litres are available for honey; whole items are also supported. Kilograms/litres accept up to three decimals; item counts must be whole numbers. Packaging and handovers retain the same unit.
6. Select the certifier receiving the review request. Choose an independent active wallet. Select standard or controlled assurance.
7. Optionally attach a JPG/PNG batch photo (up to 5 MB). Preview or remove it before submitting. Without a photo, a neutral grey placeholder is displayed.
8. Submit and confirm in MetaMask. The existing contract stores references to the new metadata. No contract upgrade or chain reset is required.

The separate producer production-evidence textarea and document upload are removed. Product details, production date and location remain. The certifier can read the input declaration, quantities used and supplier documents, and still performs an independent inspection. Older production documents remain readable for historical records.

## Workspaces

- Supplier: inputs recorded by that supplier.
- Producer: their batches and inputs received by their wallet.
- Certifier: batches addressed to them, or already assigned/reviewed by them on-chain.
- Packager, transporter and retailer: batches assigned to their respective wallets.
- Admin: all stakeholder records, with the existing role controls.
- Consumer: public verification of a batch or package.

New review requests include the selected certifier in the producer-signed batch metadata. Existing batches without a selected or recorded certifier remain in the legacy unassigned review queue, so they are not stranded. Once an on-chain packager assignment or review records the certifier, that recorded assignment takes precedence. To change an already issued immutable request, contact the administrator and certification organisation; this update does not provide a reassignment transaction.

Role cards follow Supplier → Producer → Certifier → Packager → Transporter → Retailer → Consumer. Admin is in a separate management section. Controlled goods must reach the packager's facility before the certifier approves inspection, then return to the packager for sealing and release.

## What the controls do and do not establish

Workspace filtering organises the application; it is not blockchain confidentiality. Public chain records and public IPFS documents remain independently readable. The existing contract's role, ownership and custody rules remain authoritative. Selecting a certifier in new batch metadata directs the application's review queue; it does not add a new contract-level reviewer permission rule.

Input usage is a producer declaration. The application checks positive whole amounts and prevents declared use exceeding the supplied quantity in the loaded records. The existing contract does not reserve or consume input balances, so this is not an atomic inventory control and simultaneous submissions can conflict. Older batches without recorded usage cannot be included in a complete consumption total. Review these declarations during certification.

Batch photos are public, producer-provided descriptions, not inspection evidence or proof against substitution. Files are served through the existing integrity-checked IPFS document endpoint. Missing or unavailable photos show the grey placeholder. Uploaded files may remain pinned if a later transaction is cancelled.

## Visuals and accessibility

The interface uses emerald green, mint and white. Three separate AI-generated farm scenes replace the single cropped product photograph. They are labelled illustrative. The coffee, honey and dates models are local procedural WebGL meshes; no external 3D service is used. Rotate with drag, arrow keys or buttons. Automatic rotation is opt-in. Devices without WebGL show still images instead. These models are illustrations, not scans of registered products.

## Installing

Extract the update ZIP, stop only the frontend terminal, then run the included installer against your AgriChain project. Restart the frontend and hard-refresh the browser. Keep your existing saved blockchain running. The installer checks file hashes, backs up changed files and preserves .env, chain data, deployments and dependencies. No redeployment, migration or package installation is needed.
