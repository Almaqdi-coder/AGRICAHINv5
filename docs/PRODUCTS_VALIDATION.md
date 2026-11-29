# Product/Packager validation

Tested with the installed Node 24.21.0, Solidity 0.8.30, Hardhat 3.0.6, ethers 6.15.0 and headless Chrome on Windows. New tests use disposable local chains and controlled IPFS responses. They do not use the owner's saved chain, real MetaMask keys or Pinata quota.

## Completed checks

- Original registry: 25 contract tests, including permissions, review/certificate lifecycle, ownership, custody, invalid inputs and admin transfer.
- V2 products: 8 contract test groups covering coffee mass, honey volume, dates count, both packing routes, required facility receipt, independent packager/producer/inspector roles, production evidence, unique seals, exact quantities, wrong manifests, blocked legacy entry points, discrepancy resolution and cancelled batches.
- Persistence: 3 groups covering graceful and forced restarts, full records/receipts/transfers, corrupt or missing journals, duplicate writers and failed disk writes.
- IPFS adapter: 2 groups covering upload/read/download integrity and request boundaries, plus read-only operation without a configured key.
- Original browser demo: 30 groups across end-to-end, edge and demo suites. Includes all 14 original sidebar buttons, Supplier → Producer → Certifier → Transporter → Retailer → Consumer, transaction consistency, localStorage, import/export, input validation, QR/deep links and mobile layout.
- V2 browser: all three products complete registration, review, certification, packaging, collection, delivery and retailer receipt; controlled products include organisation receipt. Supplier-linked input is covered for coffee. Package QR preview, holds, unknown-package rejection, original registry read-only access, explorer quantities, new sidebars, dynamic DOM IDs and mobile layout are checked.
- Upgrade: on an isolated project copy, the backup precedes V2 deployment, old batch data stays unchanged, active roles are copied, repeat activation creates no new contract, and both registries survive a saved-node restart with the same block hash.
- JavaScript syntax checks and visual inspection of Packager and consumer views.

V2 runtime bytecode is 23,543 bytes, below the EVM's 24,576-byte limit using the project's Shanghai target and compiler settings.

## Reproduce

Run from the project root:

```powershell
npm.cmd run test:contract
npm.cmd run test:products
npm.cmd run test:persistence
npm.cmd run test:storage
```

Browser tests require Playwright and a compatible browser. `frontend/tests/products-flow.cjs` starts its own isolated saved node and web server; set AGRICHAIN_PLAYWRIGHT to the Playwright module path and AGRICHAIN_BROWSER_PATH if using installed Chrome. It intercepts the test browser's RPC requests and never sends them to the running user node. Results are written to frontend/tests/products-results.json.

`backend/test/upgrade-products.cjs` temporarily changes deployment configuration, so it must run only in an isolated project copy. It refuses a copy containing backend/data. Do not run it in the working presentation project. The original IPFS-flow test targets port 8545 and is not part of this isolated V2 suite.

## Practical limits

This is a local development system with signed participant attestations, not public consensus or proof of physical quality. A real Pinata account remains necessary for live evidence uploads. Testing uses controlled IPFS responses and does not establish the owner's current Pinata credentials/network availability. No live sensor gateway is connected.

Earlier records remain in their original contract and are read-only in the new archive interface. Their batches, certificates and input IDs are not copied into V2. Old QR links without a contract address need the correct earlier registry selected. There is no automatic completion of unfinished legacy batches. Package splitting, repacking, partial shipments, merges and physical seal hardware integration are future work.
