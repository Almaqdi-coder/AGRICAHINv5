# Historical setup notes — reference only

These are previous README instructions, retained for context. They are not the everyday startup procedure. Do not run a migration, redeploy or chain reset merely to restart the application. Start with the current root README.

---

# AgriChain — products, certification and organisation packing

## Current interface update (October 2026)

The website is live-only. Read [docs/INTERFACE_GUIDE.md](INTERFACE_GUIDE.md) for role deactivation, structured forms, larger QR codes and Yemen-inspired product stories. Apply the interface installer and restart **only the frontend**. No contract deployment or upgrade command is needed for this interface update; keep your saved blockchain running. Existing chain data, deployment configuration and Pinata settings are preserved.



Coffee, honey and dates now share a Producer workspace with product-specific evidence and quantities. Standard batches are producer packed; Controlled batches are received and packed by staff of your certification organisation. Other goods are future extensions.

## Historical V2 setup only ? skip if already activated

Apply the installer and restart the chain and frontend in separate terminals using `npm.cmd run chain` and `npm.cmd run frontend`. With both running, open a third terminal **in this project folder**:

```powershell
npm.cmd run upgrade:products
```

This backs up the saved chain/configuration, deploys V2 on the same chain, copies active participant roles and archives the previous contract configuration. Interrupted activation can be retried. **Do not run deploy, chain:new, chain:import or prepare-demo for this upgrade.**

Earlier batches and inputs remain in the original contract under **Earlier records · read only**. They are not converted into controlled-packed records. Finish any unfinished old operations using the old UI before activation if necessary; the updated archive view is read-only. New counters start at 1, so use the contract address together with each ID. New QR links include it; old unqualified QR links require selecting the earlier registry explicitly.

Refresh the website and register a separate organisation staff wallet as **Packager** in Admin. Follow [docs/PRODUCTS_AND_PACKING.md](PRODUCTS_AND_PACKING.md) for the full journey and code map. See [docs/PRODUCTS_VALIDATION.md](PRODUCTS_VALIDATION.md) for test scope. The installer leaves frontend/.env and saved chain data intact. No new dependencies are required.

Additional check: `npm.cmd run test:products`. The current interface is live-only, including old demo URLs. Historical demo browser tests are retained as source references; use the updated products-flow browser suite for the current interface.

## Saved local blockchain

The website, contract and IPFS workflows now have file-based chain persistence. No new blockchain installation or paid service is needed.

## Historical setup only: migration from a temporary node

Skip this section if the terminal already says **AgriChain saved blockchain ready**. Never import over an existing saved chain.

Keep the old blockchain running. Pause transactions, then run at the project root:

```powershell
npm.cmd run chain:import
```

Wait for **VERIFIED IMPORT**. Then stop the old node with Ctrl+C. Do not submit more transactions to it after import. Start the saved chain:

```powershell
npm.cmd run chain
```

Keep the website running in a separate terminal:

```powershell
npm.cmd run frontend
```

Open http://127.0.0.1:8080/?mode=live or http://127.0.0.1:8080/review.html. Your imported MetaMask accounts, contract address and records remain usable. **Do not redeploy after import or normal restart.**

## Every later restart

Run chain and frontend in separate terminals. The chain restores backend/data/chain.json before accepting requests. Each mined transaction is saved before its result is returned. Prefer Ctrl+C when stopping. A missing or invalid journal causes an error instead of silently creating an empty chain.

- `npm.cmd run chain:backup`: dated backup under backend/backups.
- `npm.cmd run chain:verify`: independently replay and verify the saved file.
- `npm.cmd run test:persistence`: restart and storage failure tests.
- `npm.cmd run test:contract`: contract tests.
- `npm.cmd run test:storage`: storage service tests.

Copy a backup to another disk. Keep frontend/.env private and separate; chain files do not contain IPFS document bytes.

## Fresh project only

Install dependencies with `npm.cmd --prefix backend ci`. If there is no chain to preserve and no saved journal, run `npm.cmd run chain:new`, start the frontend, then deploy once with `npm.cmd run deploy`. Optionally use `npm.cmd run prepare-demo` for sample records. Subsequent starts use chain without deployment or reseeding. Configure Pinata privately in frontend/.env.

See docs/PERSISTENT_CHAIN.md for migration, restoration and limitations, docs/LIVE_WALKTHROUGH.md for the demonstration, and docs/CODE_MAP.md for source files. Older instructions about resetting the temporary Hardhat node do not apply to the saved-chain launcher.
