import { produceImageForCategory } from '../assets.js';
import {
  findBySealOrBatch,
  getActiveCertificate,
  getConnectionInfo,
  getLatestCertificate,
  getLedgerState,
  getPackageCustodyLabel,
  getStakeholderByAddress,
  isPackageValid,
  planMatchesPackages
} from '../ledger.js';
import {
  escapeHtml,
  formatDateTime,
  formatQuantity,
  shortHash
} from '../utils.js';
import { renderSupplyChainTimelineD3 } from '../journeyChart.js';
import { deriveBatchQualityBadges, renderQualityCertificationBadges } from '../qualityBadges.js';
import {
  downloadOfficialCertificateHtml,
  openOfficialCertificateModal,
  renderCertificatePreviewCard
} from '../certificateDoc.js';
import { openQrScannerModal } from './home.js';

export function renderConsumerView(container, navigate, initialQuery = '') {
  const state = getLedgerState();
  const conn = getConnectionInfo();
  const sampleSeals = state.packages.slice(0, 4).map((p) => p.seal);
  let activeTimelineCleanup = null;

  container.innerHTML = `
    <section class="verify-header-band">
      <div class="container">
        <div class="verify-header-grid">
          <div>
            <span class="kicker">Public Consumer Verification · No Wallet Required</span>
            <h1>Verify before you trust.</h1>
            <p style="margin:12px 0 0;color:var(--text-secondary);max-width:54ch">
              Enter the tamper-evident seal number printed beside the QR label—or a batch ID—to review origin evidence, certification validity, and recorded transport conditions.
            </p>
          </div>
          <form class="seal-lookup-box" id="consumer-verify-form">
            <label class="seal-lookup-label" for="consumer-seal-input">Package seal number or batch ID</label>
            <div class="seal-input-row">
              <input id="consumer-seal-input" value="${escapeHtml(initialQuery)}" placeholder="e.g. HAD-HONEY-001" autocomplete="off" />
              <button type="submit" class="btn btn-primary">Verify</button>
            </div>
            <div class="seal-quick-links">
              <div class="sample-links">
                <span>Try:</span>
                ${sampleSeals.map((s) => `<button type="button" class="text-link-btn" data-quick-seal="${escapeHtml(s)}">${escapeHtml(s)}</button>`).join('')}
              </div>
              <button type="button" class="text-link-btn" id="consumer-qr-btn">Scan QR</button>
            </div>
          </form>
        </div>
      </div>
    </section>

    <section class="container" style="padding-top:24px;padding-bottom:48px">
      <div id="verify-output"></div>
    </section>
  `;

  const input = container.querySelector('#consumer-seal-input');
  const output = container.querySelector('#verify-output');

  const renderResult = (queryText) => {
    const clean = String(queryText || '').trim();
    if (!clean) {
      output.innerHTML = `
        <div class="empty-box">
          <p>Enter a package seal number (such as <code>HAD-HONEY-001</code>) or a batch ID (<code>BATCH-001</code>) above to inspect its traceability record.</p>
          <div style="display:flex;justify-content:center;gap:10px;flex-wrap:wrap">
            ${sampleSeals.map((s) => `<button type="button" class="btn btn-secondary btn-sm" data-empty-seal="${escapeHtml(s)}">Inspect ${escapeHtml(s)}</button>`).join('')}
          </div>
        </div>
      `;
      output.querySelectorAll('[data-empty-seal]').forEach((b) => {
        b.onclick = () => {
          input.value = b.dataset.emptySeal;
          renderResult(b.dataset.emptySeal);
        };
      });
      return;
    }

    const found = findBySealOrBatch(clean);
    if (found.type === 'not-found') {
      output.innerHTML = `
        <div class="verify-verdict-banner is-error">
          <div>
            <span class="status-label is-error">✕ Not Found</span>
            <h2 style="margin-top:6px">No matching seal or batch found for “${escapeHtml(found.query)}”</h2>
            <p style="margin:6px 0 0;color:var(--text-secondary)">
              Check the printed seal characters and confirm you are inspecting the active registry. Do not rely on unverified packaging.
            </p>
          </div>
          <button type="button" class="btn btn-secondary" id="retry-sample-btn">Load HAD-HONEY-001</button>
        </div>
      `;
      output.querySelector('#retry-sample-btn').onclick = () => {
        input.value = 'HAD-HONEY-001';
        renderResult('HAD-HONEY-001');
      };
      return;
    }

    const isPackageLookup = found.type === 'package';
    const pkg = isPackageLookup ? found.pkg : null;
    const batch = found.batch;
    const activeCert = getActiveCertificate(batch.id);
    const latestCert = activeCert || getLatestCertificate(batch.id);
    const planMatched = planMatchesPackages(batch);
    const producer = getStakeholderByAddress(batch.farmerWallet);
    const certifier = getStakeholderByAddress(batch.certifierWallet);
    const packager = getStakeholderByAddress(batch.packagerWallet);

    let verdictClass = 'is-valid';
    let verdictTag = '✓ Verified Active Record';
    let verdictTitle = isPackageLookup
      ? `Package ${pkg.seal} verified`
      : `Batch ${batch.id} certified`;
    let verdictDesc = isPackageLookup
      ? `This package belongs to certified batch ${batch.id} (${batch.name}) and matches the declared packaging plan.`
      : `Batch ${batch.id} holds an active certificate. Select an individual package seal below to inspect its delivery history.`;

    if (isPackageLookup && pkg.cancelled) {
      verdictClass = 'is-error';
      verdictTag = '✕ Package Cancelled';
      verdictTitle = `Package ${pkg.seal} has been cancelled`;
      verdictDesc = pkg.resolutionNotes || 'A certifier cancelled this package following a reported discrepancy. Do not purchase or accept this seal.';
    } else if (isPackageLookup && pkg.onHold) {
      verdictClass = 'is-error';
      verdictTag = '! Package On Hold';
      verdictTitle = `Package ${pkg.seal} is under investigation`;
      verdictDesc = pkg.issueNotes || 'A supply-chain participant flagged a discrepancy on this package. Awaiting certifier resolution.';
    } else if (!planMatched) {
      verdictClass = 'is-error';
      verdictTag = '! Packaging Plan Mismatch';
      verdictTitle = 'Recorded package sizes differ from producer plan';
      verdictDesc = 'Do not rely on this packaging claim until the certification body resolves the discrepancy.';
    } else if (!activeCert) {
      verdictClass = 'is-warn';
      verdictTag = '• Certification Pending / Inactive';
      verdictTitle = isPackageLookup
        ? `Package ${pkg.seal} — no active certificate`
        : `Batch ${batch.id} — certification pending`;
      verdictDesc = 'Production records exist on the ledger, but an active valid certificate was not found.';
    }

    const linkedInputs = state.inputs.filter((i) => batch.inputIds.includes(i.id));
    const qualityBadgeCount = deriveBatchQualityBadges({
      batch,
      pkg,
      activeCert,
      latestCert,
      linkedInputs,
      producer,
      packager
    }).length;
    const batchEvents = state.transactions.filter(
      (t) => t.batchId === batch.id || (pkg && t.reference === pkg.id)
    );
    const checkpoints = pkg ? pkg.checkpoints : [];
    const envObservations = checkpoints.filter((c) => typeof c.temperature === 'number');

    const imgSrc = batch.photoDataUrl || produceImageForCategory(batch.category);
    const imgCaption = batch.photoDataUrl
      ? 'Producer-provided batch photo'
      : `Illustrative ${batch.category.toLowerCase()} photography (not batch-specific evidence)`;

    output.innerHTML = `
      <div class="verify-verdict-banner ${verdictClass}">
        <div>
          <span class="status-label ${verdictClass}">${verdictTag}</span>
          <h2 style="margin-top:6px">${escapeHtml(verdictTitle)}</h2>
          <p style="margin:6px 0 0;color:var(--text-secondary)">${escapeHtml(verdictDesc)}</p>
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap">
          <button type="button" class="btn btn-secondary btn-sm" id="view-in-ledger-btn">Inspect in Ledger</button>
        </div>
      </div>

      <div class="verify-layout-grid">
        <div class="verify-stack">
          <div class="panel">
            <div class="panel-header">
              <div>
                <span class="kicker">${isPackageLookup ? 'Package &amp; Parent Batch Record' : 'Certified Batch Record'}</span>
                <h2>${escapeHtml(batch.name)}</h2>
              </div>
              <span class="meta-line">
                <span>${escapeHtml(batch.category)}</span>
                <span aria-hidden="true">\u00b7</span>
                <span>${batch.assurance === 1 ? 'Organisation Packed (Controlled)' : 'Producer Packed (Standard)'}</span>
              </span>
            </div>

            <div class="record-hero-split">
              <figure class="record-photo-frame" style="margin:0">
                <img src="${imgSrc}" alt="${escapeHtml(batch.name)}" referrerpolicy="no-referrer" />
                <figcaption class="record-photo-caption">${escapeHtml(imgCaption)}</figcaption>
              </figure>
              <div>
                <p style="margin:0;color:var(--text-secondary)">${escapeHtml(batch.details)}</p>
                <div class="facts-grid">
                  ${pkg ? `
                    <div class="fact-cell">
                      <span>Seal Number</span>
                      <strong class="mono">${escapeHtml(pkg.seal)}</strong>
                    </div>
                    <div class="fact-cell">
                      <span>This Package Qty</span>
                      <strong class="tabular">${escapeHtml(formatQuantity(pkg.quantity, batch.unit))}</strong>
                    </div>
                    <div class="fact-cell">
                      <span>Package Custody</span>
                      <strong>${escapeHtml(getPackageCustodyLabel(pkg))}</strong>
                    </div>
                  ` : ''}
                  <div class="fact-cell">
                    <span>Parent Batch ID</span>
                    <strong class="mono">${escapeHtml(batch.id)}</strong>
                  </div>
                  <div class="fact-cell">
                    <span>Certified Batch Qty</span>
                    <strong class="tabular">${escapeHtml(formatQuantity(batch.quantity, batch.unit))}</strong>
                  </div>
                  <div class="fact-cell">
                    <span>Harvest Date</span>
                    <strong class="tabular">${escapeHtml(batch.harvest)}</strong>
                  </div>
                  <div class="fact-cell">
                    <span>Variety</span>
                    <strong>${escapeHtml(batch.variety)}</strong>
                  </div>
                  <div class="fact-cell">
                    <span>Origin</span>
                    <strong>${escapeHtml(batch.location)}</strong>
                  </div>
                  <div class="fact-cell">
                    <span>Producer</span>
                    <strong>${escapeHtml(producer?.name || shortHash(batch.farmerWallet))}</strong>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div class="panel">
            <div class="panel-header">
              <div>
                <span class="kicker">Quality Certification</span>
                <h2>Batch Standards &amp; Verified Seals</h2>
                <p>Select any certification seal to inspect audit criteria, issuing body, and registry proof.</p>
              </div>
              <span class="meta-line">
                <span>${qualityBadgeCount} standard${qualityBadgeCount === 1 ? '' : 's'}</span>
                ${latestCert ? `<span aria-hidden="true">\u00b7</span><span class="mono">${escapeHtml(latestCert.id)}</span>` : ''}
              </span>
            </div>
            <div id="quality-cert-badges-host"></div>
          </div>

          <div class="panel">
            <div class="panel-header">
              <div>
                <span class="kicker">Supply Chain Journey</span>
                <h2>Harvest to Retail Timeline</h2>
                <p>Select or hover over any milestone to inspect actor, timestamp, and cold-chain conditions.</p>
              </div>
              <span class="meta-line">Packager: ${escapeHtml(packager?.name || 'Producer')}</span>
            </div>
            <div id="d3-journey-timeline-host"></div>
          </div>

          ${!isPackageLookup && found.packages?.length ? `
            <div class="panel">
              <div class="panel-header">
                <div>
                  <span class="kicker">Individual Packages</span>
                  <h2>Sealed units in ${escapeHtml(batch.id)}</h2>
                </div>
                <p>Select any seal below to inspect its specific custody and delivery checkpoints.</p>
              </div>
              <div class="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Seal</th>
                      <th>Package ID</th>
                      <th style="text-align:right">Quantity</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${found.packages.map((p) => `
                      <tr>
                        <td class="mono"><strong>${escapeHtml(p.seal)}</strong></td>
                        <td class="mono">${escapeHtml(p.id)}</td>
                        <td class="num-cell">${escapeHtml(formatQuantity(p.quantity, batch.unit))}</td>
                        <td>${escapeHtml(getPackageCustodyLabel(p))}</td>
                        <td><button type="button" class="btn btn-secondary btn-sm" data-open-pkg-seal="${escapeHtml(p.seal)}">Inspect Seal</button></td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            </div>
          ` : ''}

          <div class="panel">
            <div class="panel-header">
              <div>
                <span class="kicker">Provenance History</span>
                <h2>Recorded Ledger Events</h2>
              </div>
              <span class="meta-line">${batchEvents.length} confirmed transactions</span>
            </div>
            <div class="provenance-list">
              ${batchEvents.map((ev) => `
                <div class="provenance-row">
                  <div class="provenance-time">Block #${ev.blockNumber}</div>
                  <div class="provenance-body">
                    <strong>${escapeHtml(ev.summary)}</strong>
                    <p>${escapeHtml(formatDateTime(ev.timestamp))} \u00b7 Tx <code class="mono">${escapeHtml(shortHash(ev.txHash, 8, 6))}</code></p>
                  </div>
                </div>
              `).join('') || '<p style="color:var(--text-muted)">No recorded events yet.</p>'}
            </div>
          </div>

          <div class="panel">
            <div class="panel-header">
              <div>
                <span class="kicker">Shipment Observations</span>
                <h2>Environmental Condition Log</h2>
              </div>
              <span class="meta-line">Transporter-recorded observations (no live sensor gateway connected)</span>
            </div>
            ${envObservations.length ? `
              <div class="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Checkpoint</th>
                      <th>Location</th>
                      <th style="text-align:right">Temp (\u00b0C)</th>
                      <th style="text-align:right">Humidity (%)</th>
                      <th>Recorded</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${envObservations.map((c) => `
                      <tr>
                        <td><strong>${escapeHtml(c.action)}</strong></td>
                        <td>${escapeHtml(c.location)}</td>
                        <td class="num-cell">${escapeHtml(c.temperature.toFixed(1))}</td>
                        <td class="num-cell">${escapeHtml(c.humidity)}</td>
                        <td class="mono">${escapeHtml(formatDateTime(c.timestamp))}</td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            ` : `
              <div class="empty-box">
                <p style="margin:0">No shipment temperature or humidity checkpoints recorded for this selection yet.</p>
              </div>
            `}
          </div>
        </div>

        <aside class="verify-stack">
          <div class="panel">
            <span class="kicker">Certification</span>
            <h2 style="margin-bottom:14px">Digital Certificate</h2>
            ${latestCert ? `
              ${renderCertificatePreviewCard({
                batch,
                pkg,
                activeCert,
                latestCert,
                producer,
                certifier
              })}
              <div class="form-actions" style="margin-top:14px">
                <button type="button" class="btn btn-primary btn-sm" id="open-full-certificate">Inspect Full Certificate</button>
                <button type="button" class="btn btn-secondary btn-sm" id="download-cert-summary">Download Certificate</button>
                ${latestCert.hasIpfsDoc && String(latestCert.cid || '').startsWith('ipfs://')
                  ? `<a class="btn btn-secondary btn-sm" href="/api/storage/document/${encodeURIComponent(latestCert.cid.slice(7))}" target="_blank" rel="noopener">IPFS Evidence</a>`
                  : ''}
              </div>
            ` : `
              <div class="empty-box">
                <p style="margin:0">No digital certificate has been issued for this batch yet. Assigned certifier: ${escapeHtml(certifier?.name || 'Pending')}</p>
              </div>
            `}
          </div>

          <div class="panel">
            <span class="kicker">Agricultural Inputs</span>
            <h2 style="margin-bottom:14px">Linked Input Trail</h2>
            ${linkedInputs.length ? `
              <div class="cert-facts-list">
                ${linkedInputs.map((inp) => `
                  <div class="cert-fact-row" style="flex-direction:column;align-items:flex-start;gap:4px">
                    <div style="display:flex;justify-content:space-between;width:100%">
                      <strong class="mono">${escapeHtml(inp.id)}</strong>
                      <span class="status-label is-valid">✓ ${escapeHtml(inp.compliance)}</span>
                    </div>
                    <span>${escapeHtml(inp.product)} \u00b7 ${escapeHtml(formatQuantity(inp.qty, inp.unit))}</span>
                  </div>
                `).join('')}
              </div>
            ` : `
              <p style="margin:0;font-size:13.5px;color:var(--text-secondary)">
                ${batch.noExternalInputs
                  ? `Producer declaration: ${escapeHtml(batch.noExternalReason)}`
                  : 'No external agricultural inputs linked.'}
              </p>
            `}
          </div>

          <div class="panel">
            <span class="kicker">Blockchain Proof</span>
            <h2 style="margin-bottom:14px">Registry Anchors</h2>
            <div class="cert-facts-list">
              <div class="cert-fact-row">
                <span>Network</span>
                <strong class="mono">Chain ${conn.chainId} (${conn.isLive ? 'Live' : 'Preview'})</strong>
              </div>
              <div class="cert-fact-row">
                <span>Registry</span>
                <code class="mono">${escapeHtml(shortHash(conn.address, 8, 6))}</code>
              </div>
              <div class="cert-fact-row">
                <span>Batch Block</span>
                <strong class="mono">#${batch.block}</strong>
              </div>
              <div class="cert-fact-row">
                <span>Packaging Plan</span>
                <span class="status-label ${planMatched ? 'is-valid' : 'is-error'}">
                  ${planMatched ? '✓ Plan Matched' : '! Mismatch'}
                </span>
              </div>
            </div>
          </div>
        </aside>
      </div>
    `;

    const qualityHost = output.querySelector('#quality-cert-badges-host');
    if (qualityHost) {
      renderQualityCertificationBadges(qualityHost, {
        batch,
        pkg,
        activeCert,
        latestCert,
        linkedInputs,
        producer,
        packager
      });
    }

    const d3Host = output.querySelector('#d3-journey-timeline-host');
    if (d3Host) {
      if (typeof activeTimelineCleanup === 'function') activeTimelineCleanup();
      activeTimelineCleanup = renderSupplyChainTimelineD3(d3Host, {
        batch,
        pkg,
        activeCert,
        latestCert,
        producer,
        certifier,
        packager
      });
    }

    output.querySelectorAll('[data-open-pkg-seal]').forEach((btn) => {
      btn.onclick = () => {
        input.value = btn.dataset.openPkgSeal;
        renderResult(btn.dataset.openPkgSeal);
      };
    });

    const ledgerBtn = output.querySelector('#view-in-ledger-btn');
    if (ledgerBtn) ledgerBtn.onclick = () => navigate(`ledger/${encodeURIComponent(batch.id)}`);

    const certCtx = latestCert ? {
      batch,
      pkg,
      activeCert,
      latestCert,
      producer,
      certifier
    } : null;

    const fullCertBtn = output.querySelector('#open-full-certificate');
    if (fullCertBtn && certCtx) {
      fullCertBtn.onclick = () => openOfficialCertificateModal(certCtx);
    }

    const dlCertBtn = output.querySelector('#download-cert-summary');
    if (dlCertBtn && certCtx) {
      dlCertBtn.onclick = () => downloadOfficialCertificateHtml(certCtx);
    }
  };

  container.querySelector('#consumer-verify-form').onsubmit = (e) => {
    e.preventDefault();
    renderResult(input.value);
  };

  container.querySelectorAll('[data-quick-seal]').forEach((btn) => {
    btn.onclick = () => {
      input.value = btn.dataset.quickSeal;
      renderResult(btn.dataset.quickSeal);
    };
  });

  container.querySelector('#consumer-qr-btn').onclick = () => {
    openQrScannerModal((seal) => {
      input.value = seal.toUpperCase();
      renderResult(seal);
    });
  };

  renderResult(initialQuery);
  return () => {
    if (typeof activeTimelineCleanup === 'function') activeTimelineCleanup();
  };
}
