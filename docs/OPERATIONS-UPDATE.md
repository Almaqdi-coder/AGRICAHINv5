# Input updates and workspace improvements

## What changes

- **Supplier → My input records:** open a record and choose **Update pending status**, or expand **Update a pending input**. Choose Compliant or Non-compliant and enter the review reason. The supplier signs the change using the same input ID. Only the original supplier with an active Supplier role can resolve a pending input. A final status cannot be changed using this action. History includes the update transaction and evidence reference.
- **Producer → New batch:** product details are optional. Product name, quantity/unit, production date/location, certifier and input declaration checks remain required.
- **Producer → Package deliveries:** the visible header button opens batch/package selection. Enter a package count or check individual packages, then select a transporter and retailer. Each selected package requires a separate wallet confirmation. Rejecting a request stops the sequence; confirmed assignments remain saved and uncompleted packages remain selected. Assignments can be changed only before collection; held and cancelled packages are excluded. This is a convenience sequence, not one atomic blockchain transaction.
- **Administrator → Stakeholders:** open a record and choose **Edit public profile**. Update name, organisation, public location and optional JPG/PNG photo. Wallet address and roles are unchanged. Deactivation/reactivation remain separate controls. Other participants use **My profile** to view their own details and ask the administrator for corrections.
- **Home:** a visible Home button is available in every workspace and consumer verification. The blockchain explorer already has a Home link.
- **IoT:** producer monitoring and transporter conditions explicitly identify future sensor integration. No gateway is connected. Manually entered conditions must not be presented as device measurements.
- **Blockchain records:** the website explorer requires an administrator wallet signature and a short-lived session. Signing in sends no blockchain transaction and costs no gas. A wallet switch signs out. The link is hidden for other roles.

## Privacy scope

The explorer restriction protects the website page. It does not make blockchain data confidential: anyone with access to the local RPC can read the ledger, and public IPFS content can be retrieved by its reference. Profile fields/photos are public; do not store private contact details. The server keeps the Pinata key private.

## Why a new registry is needed

The existing contract has no in-place upgrade mechanism. V5 is a new registry on the same saved chain. Activation copies and verifies every supplier input under its original ID, including supplier, recipient, quantity, unit, status, metadata reference and timestamp. Input IDs continue from the original sequence. Profiles and role states are copied, including inactive participants without reactivating them.

Earlier batches, certificates and packages stay in their original registry, available through the read-only registry selector. They are not migrated or reset. A status update in V5 does **not** modify an old input or old batch in V4. Complete any ongoing V4 shipments before activation if you still need to write to them through the website. New batches created after activation belong to V5.

The activation script backs up the saved chain, records a resume journal, verifies imported records, and only then switches the website configuration. If interrupted, rerun the same upgrade command. If it reports a source-record mismatch, stop and inspect the message; do not delete the journal or reset the chain. Keep other users from writing to the old registry during activation.

## Installation

1. Extract the update ZIP into a separate folder.
2. Keep the saved blockchain running. Stop the frontend terminal with Ctrl+C. Finish ongoing old-registry workflows before activation.
3. Run the included `INSTALL-UPDATE.cmd`, or run `node install-update.cjs "C:\Users\almaq\Desktop\FYP\AgriChain"` from the **extracted update folder**.
4. Open another terminal in `C:\Users\almaq\Desktop\FYP\AgriChain` and run `npm.cmd run upgrade:inputs` once. This requires the existing Assurance V4 deployment and the saved-chain launcher for this exact project.
5. After activation succeeds, run `npm.cmd run frontend`, open `http://127.0.0.1:8080/?mode=live`, and press Ctrl+F5.

Do not run deploy, chain:new, chain:import or a reset. No new dependencies are required. The installer preserves .env, node_modules, saved blockchain, active deployment and signed packaging plans. The activation command then intentionally updates deployment/configuration to V5 after verification. It is separate from file installation.

If `upgrade:inputs` is missing, the installer has not been run against the project you opened. Run the installer from its extracted folder first; do not copy or replace the whole project manually.

## Verification

Isolated test-chain checks cover V4-to-V5 migration, exact input copying, same-ID status updates and denied writes, interrupted/resumed activation, repeat activation, and persistence after restart. Browser checks cover controlled certification, packing, independent shipments/receipts, QR verification, wallet rejection, bulk selection and partial retry, admin profile editing, optional product details, role guards, Home navigation, IoT labels, responsive layout and unique DOM IDs. Administrator sign-in checks cover non-admin rejection, nonce replay, registry changes, logout and cross-origin rejection.

Pinata uploads use a controlled test transport; no real documents were published. Browser wallet and camera input are simulated for testing. Physical sensors and real webcam hardware are not validated by these tests. The actual desktop project and saved blockchain are not altered while building this update.
