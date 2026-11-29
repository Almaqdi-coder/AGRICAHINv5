> Saved-chain update: use the root `npm run chain` command. Normal restarts preserve records; do not redeploy. See `docs/PERSISTENT_CHAIN.md` from the project root. Instructions below describing temporary-node resets apply only to the old temporary launcher.

# Live walkthrough — website, code and blockchain

Allow about 10–15 minutes. Open the website, the Blockchain tab and the VS Code workspace before your supervisor arrives. Leave both servers running. Avoid showing the node's startup private-key list or opening `.env` on screen.

## 1. Explain the scope on the homepage

“This is an agricultural traceability prototype. Role-specific records are stored in a local Ethereum smart contract. Product details and certificate evidence are stored on IPFS. The physical sensor connection is the next stage.”

The homepage now reads the demonstration batch from the deployed contract. The condition values are labelled **manual checkpoint** values; the sensor gateway is labelled **hardware pending**.

## 2. Follow the demonstration batch

Click **Verify this batch**. Show its name, farm description, weight, harvest, custody timeline and current certificate. Explain that product details are demonstration data; a valid certificate means the contract's validity rules pass, not that an independent farm inspection occurred.

Download the certificate evidence. Open the downloaded text file and point out its demonstration label. The app checks the document's bytes against the size and SHA-256 digest in the content-addressed certificate metadata.

## 3. Inspect the blockchain proof

Open **Blockchain** (`review.html`). The preferred demonstration batch is selected automatically.

- Show the local chain ID, deployed contract address and current block height.
- Show the batch's confirmed transactions in order: supplier input, farmer batch, assignment, compliance, certificate, collection, checkpoint, delivery and retail receipt.
- Click a transaction hash. Show its receipt status, block, sender, contract address and decoded event fields.
- Uncheck the batch filter to show the whole registry, including stakeholder registration history.

This screen reads the local RPC directly; its receipt data is not a simulated transaction list. A transaction can emit multiple events, so the screen groups events by transaction hash.

## 4. Show the implementation in VS Code

Open these files in this order:

1. `backend/contracts/AgriChainRegistry.sol`: roles; InputRecord/Batch/Review/Certificate data structures; `registerBatch`; `reviewBatch`; `issueCertificate`; `isCertificateValid`; custody methods and events.
2. `frontend/js/live.js`: `write` requests MetaMask signatures and waits for successful receipts; `sync` builds the shared state from contract getters and events at one block.
3. `frontend/server/storage.cjs`: upload requests use a server-only JWT; metadata and document integrity are checked before serving content.
4. `frontend/js/ipfs.js`: browser uploads, error handling and evidence downloads.
5. `backend/test/registry.test.js` and `frontend/tests/storage.test.cjs`: examples of permissions, invalid custody, certificate validity, malformed upload and altered-file rejection tests.

Use the editor's search for these function names. Do not open `.env`. The bundled ethers library under `frontend/js/vendor` is a dependency, not handwritten project code.

## 5. Optional live write

Use the correct MetaMask role and submit a new record through its workspace. For the least disruption, create a separate farmer batch using an input assigned to that farmer. Do not revoke the prepared demonstration certificate or change its review during the main walkthrough: that deliberately changes its valid status.

The preparation script uses unlocked local development accounts to build repeatable sample data. Normal website actions use MetaMask. Be explicit about this distinction if showing `scripts/prepare-demo.cjs`.

## 6. Close with the next stage

Completed: role workspaces, local Solidity registry, MetaMask signing, shared ledger, custody, certificates, IPFS evidence, local QR verification and automated checks.

Next: obtain the supervisor's sensor hardware, build the ingestion API, validate actual readings, then plan public hosting/testnet deployment and additional security review. The local QR URL is not yet a public website URL.

## If something fails during the review

- **Connection unavailable:** check both terminals. Avoid an unnecessary blockchain restart.
- **Metadata unavailable:** check internet/Pinata access and refresh. On-chain records can still be inspected without descriptive metadata.
- **Wrong wallet:** select the role account in MetaMask and reconnect that account to the site.
- **Node was restarted:** follow the rebuild commands in the root README. Existing local block history has been cleared; do not present old saved hashes as current receipts.
