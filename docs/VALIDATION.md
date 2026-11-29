# Supervisor review validation

Prepared against the user's running local chain 31337 and configured Pinata service.

## New demonstration

- Existing contract: `0x5FbDB2315678afecb367f032d93F642f64180aa3`.
- Prepared batch: **BATCH-002 — Supervisor Demo — Arabica Coffee**.
- Weight: 120 kg; custody: received by retailer.
- Current certificate: **CERT-003**, issued by the demonstration certifier, with sample evidence on IPFS.
- Nine confirmed local transactions recorded in blocks **17–25**. See `backend/deployments/supervisor-demo.json` for hashes and IDs.
- Re-running the preparation command reported the existing demo as ready and did not create another batch.
- Previous batch and certificate records were retained. The node was not reset and the contract was not redeployed during preparation.

These are real local development transactions and real public IPFS sample uploads. Product and farm descriptions are explicitly fictional demonstration data. Conditions were entered manually, not collected from hardware.

## Website checks

Passed: readable IPFS descriptions; selected-batch filtering; real transaction receipts and decoded events; integrity-checked sample download; consumer verification; consistent homepage preview; 390px mobile layout; failure handling that clears stale proof; and no browser JavaScript exceptions.

The prepared source was served from an isolated preview. That environment could not reach Pinata directly, so browser requests to the unchanged storage API were routed to the user's already-running, configured local IPFS service. This used real uploaded content, not a provider fixture. The packaged version should be started normally with the user's private `.env` copied into `frontend`.

Storage service tests were also rerun using the controlled provider fixture. Those test public-upload request fields, invalid data, private-file protection, request boundaries and altered-content rejection. A fixture test does not by itself establish external provider availability.

The existing demo-mode browser suite was rerun against this frontend. Its individual results are included under `frontend/tests`.

JavaScript syntax was checked across source, server, scripts and test files. The packaged Solidity source is unchanged from the working backend. Smart-contract behavioral tests are included for reproduction; they were not rerun during this presentation-only cleanup.

## Limits

The live review is local to this computer. Resetting Hardhat removes its in-memory records, and a ZIP is not a chain snapshot. IPFS retrieval requires an available gateway. Hardware IoT, public hosting/testnet deployment and production security validation remain future work. MetaMask's own approval UI was not automated by these browser checks.

## File persistence update ? 2026-09-26

Three new integration groups passed: complete supply-chain journey and independently signed ETH transfer across graceful and forced process restarts; missing/corrupt journal and duplicate writer handling; simulated disk failure with no successful acknowledgement and previous file preserved. All 25 existing contract tests and both storage test groups were rerun and passed. The currently running user chain was read-only imported at block 30, with all block hashes, receipts, balances and AgriChain records verified by independent replay. No transaction was sent to that original chain.

These tests use the real pinned Hardhat engine. Node restart uses a new OS process. Pinata storage tests use a controlled test transport. The deployed contract source and ABI are unchanged. Desktop installation remains a user step because the session cannot write there.

Browser verification: the existing live website was routed to the isolated restored RPC. Four saved batches and eight stakeholders loaded; the explorer displayed historical transactions and a confirmed receipt. No browser JavaScript errors occurred. The original port-8545 chain was not modified.
