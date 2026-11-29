# AgriChain

Product traceability for coffee, honey and dates, with a Hadramout, Yemen focus. Producers record their goods and packaging plans; certifiers review them; organisation packagers, transporters and retailers record their assigned work. Consumers verify an individual package by its seal or QR code.

## Start your existing project

Open **AgriChain.code-workspace** in VS Code. Use two terminals in this project folder.

Terminal 1 — saved blockchain:

```powershell
npm.cmd run chain
```

Wait for **AgriChain saved blockchain ready**. Terminal 2 — website and document service:

```powershell
npm.cmd run frontend
```

Open **http://127.0.0.1:8080/?mode=live**. The blockchain explorer is at **http://127.0.0.1:8080/review.html**. Keep both terminals running. When finished, stop each with **Ctrl+C**. Start with the same commands next time.

Normal restart does not require deployment, migration, importing or reseeding. The persistent chain restores its existing records. `deploy`, `chain:new`, `chain:import` and `upgrade:*` are setup/migration tools, not startup commands.

## Before using a workspace

1. Choose the **AgriChain Local** network in MetaMask and the account registered for the role.
2. Open the matching workspace. Its **Quick guide** explains the role's tasks.
3. Use **Refresh records** after another participant completes an action.
4. Read field errors and transaction status before retrying a failed action.

Consumers can read verification records without signing a transaction. A local `127.0.0.1` QR link works only on this computer; it is not a publicly hosted website.

## Project folders

| Location | Purpose |
| --- | --- |
| `frontend/index.html`, `frontend/css/`, `frontend/js/` | Website structure, appearance and interactions |
| `frontend/server/`, `frontend/start-local.cjs` | Local website service, Pinata storage adapter and signed producer plan service |
| `frontend/config/` | Current registry and earlier read-only registry references |
| `backend/contracts/` | Solidity source; versioned contracts are retained for existing records |
| `backend/scripts/` | Compilation, persistent node and chain-file utilities |
| `backend/deployments/`, `backend/artifacts/` | Deployment records and compiled contract interfaces |
| `scripts/` | Setup, synchronization and version-specific upgrade tools |
| `frontend/tests/`, `backend/test/` | Automated checks, including earlier-version regression tests |
| `docs/` | Current guides and clearly separated historical setup reference |

Generated dependencies, test screenshots and dated update backups are hidden from the normal VS Code view where appropriate. They are not deleted. Turn off the relevant `files.exclude` setting or use Windows Explorer to see them.

## Preserve these files

- `backend/data/`: the saved blockchain. Back it up with `npm.cmd run chain:backup`; copies are stored in `backend/backups/`.
- `frontend/server/data/packaging-plans/`: producer-signed plans for older unfinished batches. Include this folder in your backups.
- `backend/deployments/` and `frontend/config/`: contract addresses and references needed to read the correct records.
- `frontend/.env`: private Pinata configuration. Keep it private and back it up separately.
- `.agrichain-update-backups/`: previous source files saved by update installers. Keep them until you no longer need rollback.

Chain files contain references to IPFS documents, not all document bytes. Preserve source documents and your Pinata account separately.

## Current guides

Start with the [documentation index](docs/README.md), [producer plans and seals](docs/PRODUCER_PACKAGING.md), and [presentation checklist](docs/FINAL_REVIEW.md).

The interface displays the active contract version. V3 and V4 have different controlled certification order; the interface follows the selected registry. Website restrictions and contract guarantees are distinguished in the guides. No physical sensor gateway is connected; conditions are recorded shipment observations.
