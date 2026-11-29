# Source map

| Folder / file | Responsibility |
| --- | --- |
| `frontend/index.html`, `frontend/css/` | Existing professional website and role dashboards |
| `frontend/js/dashboard.js` | Sidebar views, shared presentation, tables and demo interactions |
| `frontend/js/live.js` | Live contract reads, wallet roles, writes and transaction confirmation |
| `frontend/js/ipfs.js` | Same-origin storage API client and certificate downloads |
| `frontend/server/storage.cjs` | Public Pinata uploads, reference validation and content integrity |
| `frontend/start-local.cjs` | Local HTTP server; serves public assets and protects private configuration |
| `frontend/review.html`, `frontend/js/review.js` | Read-only contract transaction and receipt inspection |
| `frontend/js/presentation.js` | Homepage preview using the existing live state |
| `backend/contracts/AgriChainRegistry.sol` | Solidity access control, record ownership, custody and certification |
| `backend/scripts/compile.js` | Pinned Solidity compiler settings and artifact generation |
| `backend/scripts/deploy-local.js` | Local contract deployment |
| `backend/test/registry.test.js` | Smart-contract behavioral tests |
| `scripts/sync-deployment.cjs` | Copies the latest public deployment configuration to the frontend |
| `scripts/prepare-demo.cjs` | Explicit, repeatable sample-data preparation on local chain 31337 |
| `backend/deployments/supervisor-demo.json` | Public demo IDs, IPFS evidence reference and transaction journal |

## Data path

Browser form → local upload API → Pinata public IPFS → metadata CID → MetaMask → Solidity contract → confirmed event → dashboards and consumer view.

Read-only verification needs the local server and local RPC, but no wallet. New writes require the appropriate wallet role. Physical IoT is not in this path yet; current shipment conditions are manually entered.

## Commands for code review

- `npm.cmd run test:storage`: tests the storage service using a controlled Pinata test transport; no paid/public upload.
- `npm.cmd run test:contract`: after installing backend dependencies, compiles and runs the Solidity behavior tests on Hardhat's test network.
- Frontend browser tests are under `frontend/tests`. Their setup and scope are documented in `frontend/TEST_REPORT.md`.

The browser test harnesses may inject test wallets. Those fixtures are not imported by the served website. The source tree contains no private wallet keys or Pinata JWT.

## Saved chain

`backend/scripts/persistence.js` implements file capture and deterministic replay; `persistent-node.js` exposes the saved RPC; `chain-files.js` imports/verifies/backs up records. See `PERSISTENT_CHAIN.md`.
