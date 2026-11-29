# Website cleanup and validation

Validated on 18 October 2026 using Chrome, Playwright, temporary V3/V4 blockchains and fixture IPFS storage.

## Changes

- Removed the superseded homepage hero, product rotation, capability cards, hidden metrics, latest-record preview, extra gallery and verification banner. Retained one homepage and three product images.
- Kept the version-aware workflow guide under an expandable “Explore the full product journey” control.
- Removed `presentation.js`, unused metric writers, the hidden product rotation timer and a second workflow guide renderer.
- Moved producer registration, cards and dialogs into `producer-complete.js`. `modern-workspace.js` handles homepage verification only.
- Replaced competing card click handlers with one delegated handler. Cards update only when their content changes, preserving keyboard focus on unrelated clicks.
- Applied search and status filters in one render pass, including whitespace trimming, and added an accessible dialog title.
- Consolidated browser RPC routing and administrator sign-in fixtures. Updated delivery assertions to the current bulk assignment form.

## Results

| Check | Result |
| --- | --- |
| V4 operations browser suite | 31 checks passed; zero page errors |
| V3 compatibility browser suite | 28 checks passed; zero page errors |
| Storage and packaging unit tests | 6 tests passed |
| Administrator access | 6 checks passed |
| Frontend JavaScript syntax | Passed |
| Desktop and mobile screenshots | Inspected; no horizontal overflow |

Browser coverage includes wallet-specific drafts, certification ordering, receipt, packing, release, package assignments, rejected transactions, delivery, independent package holds, revocation, QR labels, camera cleanup, signed legacy plans, administrator authorization, all six staff shells, search and keyboard batch details.

The suites use real local contract execution with a simulated wallet and controlled IPFS transport. They do not verify the installed MetaMask extension or the external Pinata service. Saved chain data, existing deployments and private credentials were not changed.

## Repeat the checks

Install the declared frontend dependencies and a Playwright Chromium browser, then run from the project root:

```powershell
npm.cmd --prefix frontend run test:unit
npm.cmd --prefix frontend run test:ui
node frontend/tests/admin-access.cjs
```

An existing Chrome installation can be selected through `AGRICHAIN_BROWSER_PATH`. A separately installed Playwright package can be selected through `AGRICHAIN_PLAYWRIGHT` for the browser suites.

Detailed results are saved in `frontend/tests/operations-v4-results.json`, `frontend/tests/staff-complete-v3-results.json` and `frontend/tests/admin-access-results.json`. Cleanup screenshots are saved as `frontend/tests/cleanup-home-desktop.png` and `frontend/tests/cleanup-home-mobile.png`.
