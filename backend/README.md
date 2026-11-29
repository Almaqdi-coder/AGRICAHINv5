> Saved-chain update: use the root `npm run chain` command. Normal restarts preserve records; do not redeploy. See `docs/PERSISTENT_CHAIN.md` from the project root. Instructions below describing temporary-node resets apply only to the old temporary launcher.

# AgriChain — backend Step 2

This is the Solidity contract and local development project for the existing AgriChain Professional V2 frontend.

**Status: source and tests prepared; compilation and blockchain test execution are pending.** The preparation environment could not download npm dependencies. JavaScript syntax was checked, but that does not establish that the contract compiles or that its tests pass. See `VALIDATION.md`.

## Start here

1. Extract this ZIP to its own folder, alongside your frontend. Do not replace the frontend files.
2. Open **AgriChain_Backend_Step_2** in VS Code.
3. Use Node.js **24 LTS** with npm. Open VS Code's terminal in this folder.
4. Run these commands one at a time:

```sh
node --version
npm install
npm test
```

`npm install` needs internet. It installs the project-local tools and creates `package-lock.json`; retain that file after a successful install to lock transitive dependencies. Direct versions are pinned in `package.json`. No verified lockfile is included because dependency installation could not run here.

`npm test` first compiles the actual Solidity source, then runs 25 test cases on a temporary local Hardhat blockchain. It needs no MetaMask wallet, Sepolia ETH or private key. Stop here if it fails and share the terminal output so the actual error can be resolved before deployment.

If PowerShell blocks `npm.ps1`, use `npm.cmd install` and `npm.cmd test` without changing your system execution policy.

## What the contract implements

- Administrator-managed registration and operational roles, plus delayed two-step administrator transfer.
- Supplier input records tied to a registered farmer.
- Farmer-owned batches with 1–20 distinct input references and positive quantities.
- Assigned transporter and retailer wallets, fixed after collection.
- Certifier reviews, certificate issuance, expiry and issuer revocation.
- Certificate validity tied to the latest approved review and selected certificate.
- Collection, transit checkpoints, delivery and one retailer receipt.
- Public record reads and indexed activity events.
- Separate certification and custody: expiry/revocation during transit does not erase delivery facts.

The access-control implementation extends [OpenZeppelin's admin rules](https://docs.openzeppelin.com/contracts/5.x/api/access). Local chain configuration follows [Hardhat's simulated network model](https://hardhat.org/docs/reference/configuration).

## After tests pass: local demonstration

In terminal 1:

```sh
npm run node
```

Keep it open. In a second terminal in this same project folder:

```sh
npm run deploy:local
npm run demo:local
```

Deployment uses the first local test account as administrator, with a one-hour administrator-transfer delay. The other local accounts act as supplier, farmer, certifier, transporter and retailer. This delay only applies to changing the administrator, not ordinary supply-chain actions.

The demo script sends local EVM transactions for the whole supply chain, then reads the final receipt and certificate validity. These are transactions executed by the local blockchain, unlike the frontend's randomly generated references. They are not Sepolia transactions. Demo CIDs are fixture strings; no evidence files are uploaded.

Outputs generated when these commands succeed:

| File | Purpose |
|---|---|
| `artifacts/AgriChainRegistry.json` | Compiled ABI, bytecode, compiler metadata and runtime size |
| `deployments/local.json` | Local contract address, deployment transaction and ABI |
| `deployments/demo-result.json` | Recorded local demo transactions and final verification result |

Restarting the local chain loses its in-memory records. Deploy again after a reset. Re-running the demo on the same active chain creates a new batch. Scripts restrict deployment to loopback HTTP and chain ID 31337. Local test accounts are for development only.

## Project layout

```text
contracts/AgriChainRegistry.sol  Contract source
test/registry.test.js           25 automated cases, including wrong-role matrices
scripts/compile.js             Pinned solc build; fails on errors or excessive runtime size
scripts/local-provider.js      Local RPC/chain validation
scripts/deploy-local.js        Local deployment and ABI/address export
scripts/demo-local.js          End-to-end local supply-chain demonstration
hardhat.config.js              Local blockchain configuration
package.json                   Commands and pinned direct dependencies
VALIDATION.md                  Exact status of checks performed
CONTRACT_GUIDE.md              Data units, enums, integration and operating decisions
```

Use `npm run compile` rather than `npx hardhat compile`: this project intentionally compiles with the pinned npm `solc` package, avoiding a separate compiler download. Use `npm test` rather than `npx hardhat test`: tests use Node's built-in runner and ethers directly against Hardhat's local EVM.

## Current milestone boundary

The frontend is not connected yet. There is no Sepolia deployment, live wallet integration, upload service, database, event indexer or MQTT gateway in this step. Once local compilation and tests pass, the next step is connecting the frontend to the local registry, then preparing Sepolia integration.
