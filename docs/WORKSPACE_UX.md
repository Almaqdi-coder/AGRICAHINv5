# AgriChain V4 workspace improvements

This is a frontend-only update. It does not change contracts, registry addresses, chain history, role permissions or Pinata credentials.

## Daily work

Each authorised role gets scoped task cards with useful counts and links into the relevant workspace. Producer, certifier and packager views show a selected batch's approval and packing progress; transporters and retailers see the individual package's delivery progress. The current step names the role responsible for the next action. Holds, cancellations and certificate problems stay visible.

The producer form offers four guided steps: Product; Quantity and origin; Inputs and review team; Review and submit. Required fields are checked before continuing. Show all fields is available for experienced users. A failed final validation opens the relevant step.

Drafts are saved in this browser, separated by chain, registry and wallet address. Text, choices, supplier input allocations and the current step can be restored. Uploaded files and physical-check confirmations are not restored. Switching wallets changes drafts. A confirmed batch clears its draft. Clearing browser storage removes drafts. Draft storage is local and is not encrypted; do not enter secrets in these forms.

Package lists can be searched by package ID. Collection and receipt require a review dialog before MetaMask. Cancel returns to the unchanged form. Expected seals remain absent from observation fields; users read or scan the physical package.

## Transaction feedback

The status panel follows actual preparation, optional IPFS upload, MetaMask confirmation, blockchain confirmation and completion. Errors preserve form entries. A confirmed transaction whose record refresh fails is still described as confirmed. Technical addresses and hashes remain available under Connection details and last transaction.

## Consumer verification

The photo, seal/package quantity and certificate status appear together above the full provenance. Environmental and blockchain details can be expanded. The batch quantity remains labelled separately from the individual package quantity. This does not change the certificate's meaning or turn participant declarations into independent proof of physical quality.

## Camera scanning

Scan QR uses the browser's native QR detector and requests camera access only after a user presses Scan QR. A scanned URL must point to a seal in the selected registry; the application does not navigate to arbitrary scanned URLs. Scanning fills the observed seal; users still confirm the physical checks and review before signing. Closing or hiding the page stops the camera tracks.

Camera scanning requires a supported BarcodeDetector browser, camera permission and a secure context. Browsers without these capabilities retain manual entry and show an explanation. A localhost URL only reaches the computer running the website. Scanning from a separate phone requires a reachable HTTPS deployment; this update does not expose the local blockchain or publish the website.

## Validation

Browser tests use an isolated V4 chain and controlled storage transport. They cover drafts across wallet switches and reload, guided validation, the full controlled-assurance/package flow, cancelled wallet transactions, review dialogs, transaction completion, Admin restrictions, consumer history and responsive layout. QR parsing and camera track cleanup are tested with simulated camera/decoder APIs, not physical phone hardware.

Only changed frontend files and this guide are installed. The installer validates file hashes, backs up original files and refuses to overwrite unexpected changes. No contract activation is needed.
