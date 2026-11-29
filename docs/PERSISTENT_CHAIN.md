# AgriChain: saved local blockchain

The project keeps its locked Hardhat 3.0.6 engine. No Anvil download, new package, paid service or real ETH is required. The website and MetaMask still use http://127.0.0.1:8545 and chain ID 31337.

## One-time migration

1. Apply the update and keep the old blockchain running. Pause new transactions; website reads are fine.
2. At the project root run `npm.cmd run chain:import`.
3. Wait for **VERIFIED IMPORT**. If verification fails, leave the old node running. The import reads it without making changes, replays the transactions independently, and checks block hashes, receipts, balances and AgriChain records before saving.
4. Do not submit more transactions to the old node after import. Stop it with Ctrl+C.
5. Run `npm.cmd run chain`. Wait for the saved blockchain ready message.
6. Keep `npm.cmd run frontend` running in another terminal. Refresh the website and inspect its existing records. **Do not deploy or seed again.**

Import refuses to overwrite an existing journal. If transactions occurred after import, back up the imported data folder and move it aside while no persistent node is running, then import again before stopping the old node. Never discard your only copy.

## Daily startup and shutdown

Use `npm.cmd run chain` and `npm.cmd run frontend` in two terminals. The saved chain is restored before requests are accepted. Prefer Ctrl+C to stop. Already acknowledged mined transactions have been saved even if the process is forcibly closed.

Storage is **backend/data/chain.json**. Do not edit or delete this file. Missing/corrupt/incompatible journals cause an error; the launcher does not silently start an empty chain. There is no need for deploy or prepare-demo on a normal restart.

## How file storage works

The launcher captures signed transactions, block headers and receipts. After each mined write, it writes the complete journal to a temporary file, flushes it to disk, then atomically replaces chain.json. Only then is the transaction result returned. Reverted transactions that mine blocks are saved too. On restart it replays the original signed transactions, restores block timestamps and checks original block hashes, receipt logs and status.

This restores contract state, balances, nonces, transaction hashes, receipts and event history. It saves the public transaction history, not private wallet keys. It does not back up Pinata file contents or frontend/.env.

An action interrupted before acknowledgement may or may not have committed: inspect its receipt and records before retrying. Flushing and atomic replacement reduce interruption risk but do not protect against losing the disk or every hardware-level power failure. Keep an external backup.

## Backup and restore

Run `npm.cmd run chain:backup`. A dated folder under backend/backups contains the committed journal and available public deployment/demo configuration. Pause writes and deployments for a consistent presentation backup. Keep .env private and separate.

To restore:

1. Stop the saved blockchain and copy its current backend/data folder somewhere safe.
2. Copy the backup's chain.json into backend/data/chain.json.
3. Copy local.json into backend/deployments/local.json and deployment.json into frontend/config/deployment.json. Restore supervisor-demo.json to backend/deployments if present. For product upgrades, also restore registries.json to frontend/config, and legacy.json and products-upgrade.json to backend/deployments, from the **same backup**. Never mix chain/configuration snapshots. When restoring a pre-upgrade backup without these three files, move their newer copies aside so stale upgrade state cannot resume against an earlier chain.
4. Run `npm.cmd run chain:verify`, then `npm.cmd run chain`.

Restoring an older backup rolls records back to its saved block. MetaMask might retain pending activity from later transactions; inspect the wallet if it reports a nonce mismatch. Normal restarts preserve nonces and do not require wallet resets.

If the old in-memory chain has already stopped, import cannot recover it. Use a verified backup if available. The separately supplied backup contains only the records identified in its report.

## Intentionally new chain

Only if there is no old chain to preserve and no existing journal, run `npm.cmd run chain:new`. It saves a fresh genesis. Deploy once and optionally prepare sample data. All later starts use `npm.cmd run chain`. This command does not overwrite an existing journal.

The old `npm.cmd --prefix backend run node:temporary` command is for disposable experiments and does not save data.

## Scope and constraints

- Uses the locked Hardhat 3.0.6 dependencies and original network configuration. Import is for this project's default local chain, not an arbitrary EVM chain.
- Supports immediately mined transaction types 0, 1 and 2. MetaMask and the existing deployment/demo scripts are covered.
- HTTP JSON-RPC only; no WebSocket subscriptions. Supports read APIs used by the website and ethers.
- Reset, manual mining, snapshot/revert, impersonation and direct balance/storage overrides are blocked because they are not signed transactions. Contract tests still use a separate disposable network.
- Uses a single-writer lock. Checksums detect accidental corruption. It remains a locally controlled development chain, not public consensus.
- Startup and save work grow with history. Appropriate for this FYP; large production workloads need a database-backed node.
- Out-of-band changes or nonstandard genesis/configuration can fail import verification. Errors preserve the saved file.

## Source and tests

| File | Purpose |
| --- | --- |
| backend/scripts/persistence.js | Capture, checksums, commits, locks and replay |
| backend/scripts/persistent-node.js | RPC server, durable transaction acknowledgement |
| backend/scripts/chain-files.js | Import, registry comparison, backup and verification |
| backend/test/persistence.test.js | Full journey, transfer, restart and file-failure tests |
| backend/test/persistent-child.js | Isolated child process for restart tests |
| backend/data/import-report.json | Generated import verification report |

Run `npm.cmd run test:persistence`. Keep the lockfile and network configuration with backups. Verify a copy before changing the engine version.
