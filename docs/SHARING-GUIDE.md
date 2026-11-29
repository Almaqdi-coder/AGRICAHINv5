# Share AgriChain from your laptop

This update uses the existing saved blockchain. It does not deploy a contract, reset records, change roles, install dependencies, or publish a public service automatically. Sharing is intended for a small supervised group of testers, not production hosting.

## Install once

1. Stop only the frontend terminal with Ctrl+C. Keep the blockchain running. Stop any old Cloudflare tunnel too.
2. Extract this update ZIP to its own folder and double-click INSTALL-UPDATE.cmd. It targets `C:\Users\almaq\Desktop\FYP\AgriChain`, backs up changed files and refuses conflicting edits.
3. Do not run any upgrade, deploy, reset or chain import commands for this update.

## Start a sharing session

Keep the saved chain running with `npm.cmd run chain` in the project folder. If it is already running, do not start a second node.

In another PowerShell window:

```powershell
cloudflared tunnel --url http://127.0.0.1:8080
```

Copy the new `https://...trycloudflare.com` address from its output. It may not serve the site yet; the next step starts the website with that exact address permitted.

In a third PowerShell window:

```powershell
cd "C:\Users\almaq\Desktop\FYP\AgriChain"
npm.cmd run share -- "https://YOUR-NEW-ADDRESS.trycloudflare.com"
```

Replace the example with the real address. Use the origin only, without `/?mode=live`. Keep this window running. If port 8080 is in use, stop the old frontend terminal first.

You can continue using `http://127.0.0.1:8080/?mode=live` on your laptop. Send friends your actual HTTPS address with `/?mode=live` appended. Keep your laptop awake and online, with the blockchain, website and tunnel running.

Closing a tunnel ends access, but does not delete blockchain records. A new Quick Tunnel normally has a different address. Restart the sharing server with the new address and have testers update their MetaMask RPC URL and old QR links. To return to local-only use, stop the tunnel and shared frontend, then run `npm.cmd run frontend`.

## Friends who only verify goods

They open the shared HTTPS link and enter a seal number. They do not need a wallet for public verification. Only configured current/archived registries can be queried through the gateway; historical records remain read-only in the website. An existing QR containing localhost will not work remotely: generate its label from the shared website so its URL uses the current tunnel address.

## Friends who test stakeholder actions

1. Each friend creates or uses their own MetaMask test account and sends you only its public wallet address. Never share a seed phrase or private key. Do not import the built-in Hardhat accounts on remote devices.
2. On your laptop's LOCAL website, connect your local Admin wallet and register that address with the needed stakeholder role.
3. In MetaMask on your laptop, on AgriChain Local, send some local test ETH (for example 1 ETH) from a funded local account to the friend's address. This is your local chain's test currency, not purchased ETH. No faucet or real money is needed.
4. Each friend adds a custom MetaMask network:
   - Name: AgriChain Shared Laptop
   - RPC URL: `https://YOUR-NEW-ADDRESS.trycloudflare.com/rpc`
   - Chain ID: `31337`
   - Currency symbol: `ETH`
   - Block explorer: leave blank
5. If MetaMask already has chain 31337, edit/select its RPC URL to use the shared URL. Merely switching to an existing local network may leave its old localhost address in place. The shared website displays a Copy shared RPC URL button. Network UI wording varies by MetaMask version.
6. Open the shared website, connect the registered account and select its workspace. Before an upload, MetaMask requests a site sign-in signature; that signature costs no gas. Contract writes still require normal transaction confirmation and local test ETH.

The gateway compares the wallet's deployment receipt to the website's registry before sending an action, helping detect another local chain with the same chain ID.

## Access restrictions

- The raw blockchain port 8545 stays bound to your laptop. Do not expose it through a separate tunnel or router forwarding.
- The shared `/rpc` gateway exposes a limited set of read methods and signed raw transactions. It never exposes node-controlled signing, unlocked-account sending, reset, mining, debug or balance override commands.
- Remote writes must be signed by an active registered personal wallet, target the current registry, carry no ETH, and use chain 31337. The 20 standard Hardhat development accounts are explicitly blocked for remote writes and sign-in because their keys are public. Local administration on localhost continues to work.
- Public uploads and saved-plan writes require a short-lived wallet session; role revocation is checked again. The Pinata JWT stays server-side. Cookies are HttpOnly, Secure and SameSite on the public site.
- Request size, rate and concurrent RPC limits apply. Limits can produce a temporary busy message during heavy testing.
- Blockchain records are public to anyone with the link; this does not create ledger confidentiality. Uploaded IPFS content is public too. The administrator-only explorer keeps its additional login check.
- A registered tester can still submit records and upload public documents within their access. Only register people you trust, and deactivate their role when testing ends. Do not publish the laptop service as a production platform.

## Troubleshooting

- **cloudflared not recognised:** open a new PowerShell after installation.
- **403 / Use the configured address:** restart the shared frontend with the exact NEW tunnel origin. Regular `frontend` mode intentionally rejects tunnel requests.
- **Wallet sign-in rejected:** use a personal account registered in the current registry; standard development accounts are local-only.
- **Insufficient funds:** send local test ETH to the friend's address on your local chain.
- **Different local chain / failed wallet connection:** correct MetaMask's 31337 RPC URL to the shared `/rpc` address.
- **Website reads work but writes do not:** confirm the friend's role is active, the chain/RPC matches, and their wallet has local test ETH.
- **Temporary rate limit:** wait a minute before retrying. Avoid repeatedly reloading all dashboards.
- **Connection lost:** check laptop sleep, internet, the three running terminals, and whether the tunnel URL changed.

## Validation scope

Automated tests run an isolated saved blockchain, a simulated HTTPS tunnel origin and browser wallets with fresh test keys. They exercise remote reads, signed role transactions, IPFS through a controlled test transport, certification/packing/package delivery, rejected transactions, profile updates, upload sign-in and explicit rejection of dangerous RPC methods and public development keys. Local behaviour is tested separately. No actual Cloudflare public tunnel is opened by the installer or automated tests; the final connection from a friend's device must be checked after starting your session.
