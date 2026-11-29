import { getConnectionInfo } from './ledger.js';
import qrcode from './qrcode.js';
import {
  downloadTextFile,
  escapeHtml,
  formatDateTime,
  formatQuantity,
  openDialog,
  shortHash
} from './utils.js';

function getCertStatusMeta(latestCert, activeCert) {
  if (activeCert) {
    return {
      key: 'active',
      label: '\u2713 Active & Valid',
      stamp: 'VERIFIED ACTIVE',
      statusClass: 'is-valid'
    };
  }
  const st = latestCert?.status || 'Inactive';
  if (st === 'Revoked') {
    return {
      key: 'revoked',
      label: '\u2715 Revoked',
      stamp: 'REVOKED',
      statusClass: 'is-error'
    };
  }
  return {
    key: 'inactive',
    label: `! ${st}`,
    stamp: st.toUpperCase(),
    statusClass: 'is-warn'
  };
}

function crestSvg(size = 56) {
  return `
    <svg viewBox="0 0 64 64" width="${size}" height="${size}" fill="none" aria-hidden="true">
      <circle cx="32" cy="32" r="29" stroke="currentColor" stroke-width="1.4"/>
      <circle cx="32" cy="32" r="24.5" stroke="currentColor" stroke-width="0.9" stroke-dasharray="2.5 2.5" opacity="0.75"/>
      <circle cx="32" cy="32" r="19" stroke="currentColor" stroke-width="1.2"/>
      <path d="M32 16L41 20.2V28.4C41 35.1 37.2 40.4 32 43.2C26.8 40.4 23 35.1 23 28.4V20.2L32 16Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
      <path d="M27.6 29.2L30.8 32.4L36.8 26.2" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M18 47.5L22 44.5M46 47.5L42 44.5" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" opacity="0.65"/>
    </svg>
  `;
}

function signatureSvg() {
  return `
    <svg class="cert-signature-svg" viewBox="0 0 200 48" width="168" height="40" fill="none" aria-hidden="true">
      <path d="M12 34C22 14 33 10 35 24C36 33 27 37 25 32C24 27 42 15 51 17C58 19 48 33 56 32C64 31 73 19 79 20C84 21 77 32 85 31C92 30 98 22 104 23C109 24 106 31 113 29C122 27 132 16 142 15C150 14 140 31 151 28C162 25 174 21 188 22" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M28 39C68 36 122 35 176 37" stroke="currentColor" stroke-width="0.9" stroke-linecap="round" opacity="0.55"/>
    </svg>
  `;
}

function buildVerifyQrSvg(targetCode) {
  const verifyUrl = `${window.location.origin}/#verify/${encodeURIComponent(targetCode)}`;
  const qr = qrcode(0, 'M');
  qr.addData(verifyUrl);
  qr.make();
  return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
}

export function buildOfficialCertificateSheetHtml({
  batch,
  pkg,
  activeCert,
  latestCert,
  producer,
  certifier,
  isDownload = false
}) {
  const conn = getConnectionInfo();
  const status = getCertStatusMeta(latestCert, activeCert);
  const qrCodeTarget = pkg ? pkg.seal : batch.id;
  const qrSvg = isDownload ? '' : buildVerifyQrSvg(qrCodeTarget);
  const issueDate = latestCert.createdAt ? formatDateTime(latestCert.createdAt) : batch.harvest;

  return `
    <article class="cert-sheet is-${status.key}" aria-label="Official Digital Certificate ${escapeHtml(latestCert.id)}">
      <div class="cert-sheet-inner">
        <span class="cert-corner cert-corner-tl" aria-hidden="true"></span>
        <span class="cert-corner cert-corner-tr" aria-hidden="true"></span>
        <span class="cert-corner cert-corner-bl" aria-hidden="true"></span>
        <span class="cert-corner cert-corner-br" aria-hidden="true"></span>

        <header class="cert-sheet-top">
          <div class="cert-authority-lockup">
            <span class="cert-crest-icon">${crestSvg(52)}</span>
            <div>
              <span class="cert-kicker-line">AgriChain Traceability Registry · Chain ${conn.chainId}</span>
              <strong class="cert-authority-name">${escapeHtml(latestCert.body)}</strong>
            </div>
          </div>
          <div class="cert-id-block">
            <span class="cert-serial-label">Certificate No.</span>
            <strong class="mono cert-serial-code">${escapeHtml(latestCert.id)}</strong>
            <span class="status-label ${status.statusClass}">${escapeHtml(status.label)}</span>
          </div>
        </header>

        <div class="cert-sheet-title-block">
          <p class="cert-doc-eyebrow">Official Attestation of Origin &amp; Compliance</p>
          <h3 class="cert-doc-title">${escapeHtml(latestCert.certType)}</h3>
          <p class="cert-doc-attestation">
            This certifies that <strong>${escapeHtml(batch.name)}</strong> (${escapeHtml(batch.variety)}), produced by
            <strong>${escapeHtml(producer?.name || shortHash(batch.farmerWallet))}</strong> within
            <strong>${escapeHtml(batch.gi || batch.location)}</strong>, has passed inspection and is cryptographically anchored on the AgriChain Registry.
          </p>
        </div>

        <dl class="cert-sheet-grid">
          <div class="cert-sheet-cell">
            <dt>Batch Reference</dt>
            <dd class="mono">${escapeHtml(batch.id)}</dd>
          </div>
          <div class="cert-sheet-cell">
            <dt>${pkg ? 'Inspected Package Seal' : 'Certified Quantity'}</dt>
            <dd class="${pkg ? 'mono' : 'tabular'}">${escapeHtml(pkg ? pkg.seal : formatQuantity(batch.quantity, batch.unit))}</dd>
          </div>
          <div class="cert-sheet-cell">
            <dt>Origin Location</dt>
            <dd>${escapeHtml(batch.location)}</dd>
          </div>
          <div class="cert-sheet-cell">
            <dt>Harvest Date</dt>
            <dd class="mono">${escapeHtml(batch.harvest)}</dd>
          </div>
          <div class="cert-sheet-cell">
            <dt>Issued On</dt>
            <dd class="mono">${escapeHtml(issueDate)}</dd>
          </div>
          <div class="cert-sheet-cell">
            <dt>Valid Until</dt>
            <dd class="mono">${escapeHtml(latestCert.expiry)}</dd>
          </div>
          <div class="cert-sheet-cell">
            <dt>Assurance Route</dt>
            <dd>${batch.assurance === 1 ? 'Organisation Packed (Controlled)' : 'Producer Packed (Standard)'}</dd>
          </div>
          <div class="cert-sheet-cell">
            <dt>Inspection Evidence</dt>
            <dd class="mono">${escapeHtml(latestCert.evidenceName)}</dd>
          </div>
        </dl>

        ${latestCert.notes ? `
          <div class="cert-sheet-notes">
            <span class="cert-notes-label">Certifier Findings &amp; Assay Notes</span>
            <p>${escapeHtml(latestCert.notes)}</p>
          </div>
        ` : ''}

        <footer class="cert-sheet-footer">
          <div class="cert-signatory-col">
            ${signatureSvg()}
            <div class="cert-signatory-rule"></div>
            <strong>${escapeHtml(certifier?.name || latestCert.body)}</strong>
            <span>Authorized Certification Authority</span>
          </div>

          <div class="cert-seal-stamp-col">
            <div class="cert-embossed-seal is-${status.key}">
              ${crestSvg(64)}
              <span class="mono">${escapeHtml(status.stamp)}</span>
            </div>
          </div>

          ${qrSvg ? `
            <div class="cert-qr-col">
              <div class="cert-qr-box">${qrSvg}</div>
              <span class="mono">${escapeHtml(qrCodeTarget)}</span>
            </div>
          ` : `
            <div class="cert-qr-col">
              <span class="cert-serial-label">Verification Code</span>
              <strong class="mono">${escapeHtml(qrCodeTarget)}</strong>
              <span style="font-size:11px;color:var(--text-muted)">AgriChain Public Registry</span>
            </div>
          `}
        </footer>

        <div class="cert-crypto-strip mono">
          <span>IPFS CID: ${escapeHtml(latestCert.cid)}</span>
          <span>Block #${latestCert.block}</span>
          <span>Tx: ${escapeHtml(shortHash(latestCert.txHash, 12, 8))}</span>
          <span>Contract: ${escapeHtml(shortHash(conn.address, 8, 6))}</span>
        </div>
      </div>
    </article>
  `;
}

export function renderCertificatePreviewCard(ctx) {
  const { batch, activeCert, latestCert, producer } = ctx;
  const status = getCertStatusMeta(latestCert, activeCert);

  return `
    <div class="cert-card-parchment is-${status.key}">
      <div class="cert-card-inner">
        <div class="cert-card-head">
          <div class="cert-card-crest-row">
            <span class="cert-mini-crest">${crestSvg(36)}</span>
            <div>
              <span class="cert-card-authority">${escapeHtml(latestCert.body)}</span>
              <strong class="mono cert-card-id">${escapeHtml(latestCert.id)}</strong>
            </div>
          </div>
          <span class="status-label ${status.statusClass}">${escapeHtml(status.label)}</span>
        </div>

        <div class="cert-card-title-zone">
          <span class="cert-card-eyebrow">Official Certificate</span>
          <h3 class="cert-card-title">${escapeHtml(latestCert.certType)}</h3>
          <p class="cert-card-subject">
            Issued to <strong>${escapeHtml(producer?.name || shortHash(batch.farmerWallet))}</strong> for
            ${escapeHtml(batch.name)} (${escapeHtml(batch.id)}).
          </p>
        </div>

        <dl class="cert-card-facts">
          <div>
            <dt>GI / Origin</dt>
            <dd>${escapeHtml(batch.gi || batch.location)}</dd>
          </div>
          <div>
            <dt>Valid Until</dt>
            <dd class="mono">${escapeHtml(latestCert.expiry)}</dd>
          </div>
          <div>
            <dt>Evidence</dt>
            <dd class="mono">${escapeHtml(latestCert.evidenceName)}</dd>
          </div>
          <div>
            <dt>IPFS CID</dt>
            <dd class="mono">${escapeHtml(shortHash(latestCert.cid, 10, 6))}</dd>
          </div>
        </dl>

        ${latestCert.notes ? `<p class="cert-card-notes">${escapeHtml(latestCert.notes)}</p>` : ''}

        <div class="cert-card-sign-row">
          <div class="cert-card-sig">
            ${signatureSvg()}
            <span>Authorized Certifier · Block #${latestCert.block}</span>
          </div>
          <span class="cert-stamp-mark mono is-${status.key}">${escapeHtml(status.stamp)}</span>
        </div>
      </div>
    </div>
  `;
}

export function downloadOfficialCertificateHtml(ctx) {
  const { batch, latestCert } = ctx;
  const sheetHtml = buildOfficialCertificateSheetHtml({ ...ctx, isDownload: true });
  const doc = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>AgriChain Certificate ${escapeHtml(latestCert.id)} — ${escapeHtml(batch.id)}</title>
  <style>
    :root {
      --bg-canvas: #F8F9F6;
      --text-primary: #16241C;
      --text-secondary: #4B5E53;
      --text-muted: #67786D;
      --accent-primary: #165B3D;
      --status-valid-fg: #145A32;
      --status-warn-fg: #8E5410;
      --status-error-fg: #9F2F23;
      --font-display: Georgia, "Times New Roman", serif;
      --font-sans: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      --font-mono: ui-monospace, SFMono-Regular, Menlo, monospace;
    }
    * { box-sizing: border-box; }
    body { margin: 0; padding: 32px 20px; background: #ECEFEA; color: var(--text-primary); font-family: var(--font-sans); }
    .mono { font-family: var(--font-mono); font-variant-numeric: tabular-nums; }
    .tabular { font-variant-numeric: tabular-nums; }
    .status-label { font-size: 12.5px; font-weight: 600; }
    .status-label.is-valid { color: var(--status-valid-fg); }
    .status-label.is-warn { color: var(--status-warn-fg); }
    .status-label.is-error { color: var(--status-error-fg); }
    .cert-sheet { max-width: 820px; margin: 0 auto; background: #FBF9F4; border: 1px solid #C8BFA8; padding: 10px; box-shadow: 0 18px 44px rgba(16,28,22,0.12); }
    .cert-sheet-inner { position: relative; border: 1.5px solid #D9D1BD; padding: 32px 34px 24px; }
    .cert-corner { position: absolute; width: 16px; height: 16px; border-color: #8E7B56; border-style: solid; }
    .cert-corner-tl { top: 8px; left: 8px; border-width: 1.5px 0 0 1.5px; }
    .cert-corner-tr { top: 8px; right: 8px; border-width: 1.5px 1.5px 0 0; }
    .cert-corner-bl { bottom: 8px; left: 8px; border-width: 0 0 1.5px 1.5px; }
    .cert-corner-br { bottom: 8px; right: 8px; border-width: 0 1.5px 1.5px 0; }
    .cert-sheet-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 18px; padding-bottom: 18px; border-bottom: 1px solid #DDD6C4; }
    .cert-authority-lockup { display: flex; align-items: center; gap: 14px; }
    .cert-crest-icon { color: var(--accent-primary); }
    .cert-sheet.is-revoked .cert-crest-icon { color: var(--status-error-fg); }
    .cert-kicker-line { display: block; font-size: 11px; color: var(--text-muted); letter-spacing: 0.04em; text-transform: uppercase; }
    .cert-authority-name { display: block; font-size: 15px; margin-top: 2px; }
    .cert-id-block { text-align: right; display: flex; flex-direction: column; align-items: flex-end; gap: 2px; }
    .cert-serial-label { font-size: 11px; color: var(--text-muted); }
    .cert-serial-code { font-size: 16px; }
    .cert-sheet-title-block { text-align: center; padding: 24px 12px 22px; border-bottom: 1px solid #DDD6C4; }
    .cert-doc-eyebrow { margin: 0 0 6px; font-size: 11.5px; letter-spacing: 0.1em; text-transform: uppercase; color: #7C6A46; font-weight: 600; }
    .cert-doc-title { margin: 0; font-family: var(--font-display); font-size: 28px; line-height: 1.2; color: var(--text-primary); }
    .cert-doc-attestation { margin: 12px auto 0; max-width: 60ch; font-size: 14px; line-height: 1.65; color: var(--text-secondary); }
    .cert-sheet-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px 24px; margin: 20px 0 0; }
    .cert-sheet-cell { padding-bottom: 10px; border-bottom: 1px solid #E8E2D4; }
    .cert-sheet-cell dt { font-size: 11.5px; color: var(--text-muted); }
    .cert-sheet-cell dd { margin: 3px 0 0; font-size: 13.5px; font-weight: 600; word-break: break-word; }
    .cert-sheet-notes { margin-top: 16px; padding: 12px 14px; background: #F4F0E6; border: 1px solid #E2DAC6; }
    .cert-notes-label { display: block; font-size: 11px; font-weight: 600; color: #7C6A46; text-transform: uppercase; letter-spacing: 0.04em; }
    .cert-sheet-notes p { margin: 4px 0 0; font-size: 13px; color: var(--text-primary); }
    .cert-sheet-footer { margin-top: 22px; padding-top: 18px; border-top: 1px solid #DDD6C4; display: grid; grid-template-columns: 1.2fr auto 1fr; gap: 20px; align-items: end; }
    .cert-signature-svg { color: #1F3528; }
    .cert-signatory-rule { width: 170px; border-top: 1px solid #B8AF98; margin: 2px 0 6px; }
    .cert-signatory-col strong { display: block; font-size: 13px; }
    .cert-signatory-col span { display: block; font-size: 11.5px; color: var(--text-muted); }
    .cert-embossed-seal { display: flex; flex-direction: column; align-items: center; gap: 4px; color: var(--accent-primary); }
    .cert-embossed-seal span { font-size: 10px; font-weight: 700; letter-spacing: 0.08em; }
    .cert-qr-col { text-align: right; display: flex; flex-direction: column; align-items: flex-end; gap: 4px; }
    .cert-crypto-strip { margin-top: 18px; padding-top: 12px; border-top: 1px dashed #D6CEB8; display: flex; flex-wrap: wrap; gap: 10px 18px; font-size: 11px; color: var(--text-muted); }
    @media print { body { background: #fff; padding: 0; } .cert-sheet { box-shadow: none; } }
  </style>
</head>
<body>
  ${sheetHtml}
</body>
</html>`;

  downloadTextFile(`${latestCert.id}-${batch.id}-certificate.html`, doc, 'text/html;charset=utf-8');
}

export function openOfficialCertificateModal(ctx) {
  const { batch, latestCert } = ctx;
  const sheetHtml = buildOfficialCertificateSheetHtml({ ...ctx, isDownload: false });

  openDialog({
    kicker: `${latestCert.id} · ${batch.id}`,
    title: 'Official Digital Certificate',
    dialogClass: 'app-dialog--certificate',
    bodyHtml: `
      <div class="cert-modal-print-area">
        ${sheetHtml}
      </div>
      <div class="form-actions cert-modal-actions" style="justify-content:space-between;margin-top:8px">
        <div style="display:flex;gap:10px;flex-wrap:wrap">
          <button type="button" class="btn btn-primary btn-sm" id="cert-print-btn">Print / Save PDF</button>
          <button type="button" class="btn btn-secondary btn-sm" id="cert-download-html-btn">Download Certificate</button>
          ${latestCert.hasIpfsDoc && String(latestCert.cid || '').startsWith('ipfs://')
            ? `<a class="btn btn-secondary btn-sm" href="/api/storage/document/${encodeURIComponent(latestCert.cid.slice(7))}" target="_blank" rel="noopener">IPFS Evidence</a>`
            : ''}
        </div>
        <button type="button" class="btn btn-ghost btn-sm" id="cert-close-btn">Close</button>
      </div>
    `,
    onMount(dialog) {
      const printBtn = dialog.querySelector('#cert-print-btn');
      const dlBtn = dialog.querySelector('#cert-download-html-btn');
      const closeBtn = dialog.querySelector('#cert-close-btn');
      if (printBtn) printBtn.onclick = () => window.print();
      if (dlBtn) dlBtn.onclick = () => downloadOfficialCertificateHtml(ctx);
      if (closeBtn) closeBtn.onclick = () => dialog.close();
    }
  });
}
