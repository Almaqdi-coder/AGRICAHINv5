# AgriChain — connect Pinata

This is the complete frontend plus a local upload server. Keep your existing blockchain backend and previous frontend as backups. No smart-contract redeployment is required for this step.

## 1. Create your Pinata account

Open https://app.pinata.cloud and create an account. In **API Keys**, create a key named **AgriChain Local** with **Files write** permission (`org:files:write`). Copy the **JWT** privately. The upload service needs that JWT; it does not need your wallet private key or seed phrase.

Pinata's current setup instructions: https://docs.pinata.cloud/quickstart

## 2. Configure the extracted folder

Open this folder in VS Code. Copy `.env.example` to a new file named exactly `.env` (not `.env.txt`). Fill in:

```dotenv
PINATA_JWT=your_actual_JWT_here
PINATA_GATEWAY=gateway.pinata.cloud
PORT=8080
```

Alternatively use the gateway hostname shown in your Pinata **Gateways** section, such as `your-name.mypinata.cloud`. Enter only the hostname, without `https://` or `/ipfs/`. A gateway restricted to your account may need its access settings adjusted for public retrieval; the public default above needs no browser credentials.

Keep `.env` private. Do not paste the JWT into chat, JavaScript, the deployment JSON or a screenshot. The included server does not serve `.env`, server code or test files over HTTP. `.gitignore` excludes private environment files.

## 3. Start this version

1. Leave the existing blockchain terminal running at port 8545.
2. Stop the **old frontend** terminal with Ctrl+C if it uses port 8080.
3. In this new folder, run:

   ```powershell
   npm.cmd start
   ```

4. Open http://127.0.0.1:8080/?mode=live in your MetaMask browser.
5. The storage message should say **Pinata configured**. This means a key is present; your first successful upload confirms Pinata accepts it.

No `npm install` is needed to run the application. Use the supplied Node server, not VS Code Live Server: the upload API must run on the same origin. Your installed Node 24 supports the included server.

## 4. First certificate upload

Use the **Certifier** account (local node account #3), not the Admin account. The Step 2 demo already assigned the certifier role to that account.

1. Open **Certifier → Compliance**, choose a batch, enter assessment notes and complete both checks. Submit **Approve review** and confirm in MetaMask. This uploads the notes to IPFS and records their reference on-chain.
2. Open **Certificates**, enter the same batch ID, certificate type, issuing body and a future expiry date.
3. Choose `samples/certificate-example.txt` from this folder for the first test. PDF, PNG, JPEG and text files up to 5 MB are supported.
4. Click **Issue Certificate**. Wait while the document and certificate details upload. Then confirm the blockchain transaction in MetaMask.
5. Open the **Consumer** view, verify that batch and click **Download certificate evidence**. You can also download historical evidence from the batch's **Compliance** view.

Issuing a new certificate selects it as the batch's current certificate; an earlier certificate becomes superseded. Approving a new review also changes which certificate can be current. Use a new test batch if you want to preserve the original BATCH-001 certificate unchanged.

The sample is clearly marked as demonstration evidence. It is not a genuine certification document.

## Public storage and failed transactions

Uploads use **public IPFS**. All newly submitted descriptive details—including names, locations and notes—and certificate files may be retrieved by anyone who knows their CID. Use non-sensitive demonstration data.

Uploading happens before the blockchain confirmation. If you reject MetaMask or the transaction fails, an already uploaded file can remain pinned in Pinata. No successful blockchain record is claimed in that case. Review unused pins in your Pinata account; the application never deletes or unpins files automatically. Unpinning does not guarantee removal of copies elsewhere on IPFS.

## Existing records and other browsers

- Newly created records use `ipfs://...` metadata references in the existing contract.
- Earlier `local:sha256:...` records remain readable when their original browser cache exists. They are not automatically migrated or rewritten.
- Old command-line placeholder CIDs may have no retrievable metadata. Their on-chain custody and certificate validity remain readable.
- A fresh browser can retrieve **new** metadata from IPFS without having the old browser's localStorage. It still needs access to your running frontend server and local blockchain.
- QR links are still local development links. IPFS storage alone does not make your `127.0.0.1` website or blockchain accessible from a phone or another computer. Public hosting/testnet comes later.

Keep one frontend hostname and port when possible so older browser-only descriptions remain accessible. Never copy a private `.env` into a public static hosting directory.

## Integrity and availability

Small metadata files use CIDv1 raw SHA-256 content identifiers. Retrieval checks the returned metadata bytes against that CID. Certificate metadata contains the document CID, file size and SHA-256 digest. A download is returned only if its bytes match that size and digest. Files download as attachments rather than executing inside the application.

These checks establish consistency with the recorded content. They do not prove that the issuer's real-world claims are true. A valid on-chain certificate can still have temporarily unavailable IPFS evidence; the UI does not invent replacement descriptions or documents.

If an upload fails, check your key's Files write permission, account allowance and internet connection. If retrieval fails, try **Refresh records**, check your gateway and allow time for the uploaded content to become available. Restart the server after changing `.env`.

## Validation status

Automated service and browser tests passed using a **test Pinata transport** and a separate local test-contract deployment. No real Pinata account or JWT was available during development, so a successful public Pinata upload has not yet been demonstrated. The first upload above is the remaining account integration check.

API implementation reference: https://docs.pinata.cloud/api-reference/endpoint/upload-a-file
CID integrity background: https://docs.ipfs.tech/concepts/content-addressing/
