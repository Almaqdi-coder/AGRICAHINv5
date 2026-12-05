import qrcode from '../qrcode.js';
import {
  confirmRetailReceipt,
  getActiveCertificate,
  getActiveWallet,
  getBatchPackages,
  getConnectionInfo,
  getLedgerState,
  getPackageCustodyLabel,
  getStakeholderByAddress,
  getStakeholdersByRole,
  issueCertificate,
  planMatchesPackages,
  receiveBatchAtFacility,
  recordTransportAction,
  releasePackedBatch,
  reportPackageDiscrepancy,
  resolvePackageHold,
  revokeCertificate,
  sealPackagesForBatch,
  submitBatchReview
} from '../ledger.js';
import {
  downloadTextFile,
  escapeHtml,
  formatDateTime,
  formatQuantity,
  openDialog,
  shortHash,
  showToast,
  todayISO
} from '../utils.js';

function recordTxModal(title, tx) {
  showToast(title);
  openDialog({
    kicker: 'Confirmed Blockchain Transaction',
    title,
    bodyHtml: `
      <div class="cert-facts-list">
        <div class="cert-fact-row"><span>Transaction Hash</span><code class="mono">${escapeHtml(shortHash(tx.txHash, 14, 10))}</code></div>
        <div class="cert-fact-row"><span>Block Number</span><strong class="mono">#${tx.blockNumber}</strong></div>
        <div class="cert-fact-row"><span>Event</span><strong>${escapeHtml(tx.eventName)}</strong></div>
      </div>
    `
  });
}

function generatePackageSealSvg(pkg, batch) {
  const verifyUrl = `${window.location.origin}/#verify/${encodeURIComponent(pkg.seal)}`;
  const qr = qrcode(0, 'M');
  qr.addData(verifyUrl);
  qr.make();
  return {
    verifyUrl,
    svgTag: qr.createSvgTag({ cellSize: 5, margin: 4, scalable: true }),
    printableSvg: `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="720" viewBox="0 0 600 720">
      <rect width="600" height="720" fill="#ffffff"/>
      <text x="300" y="54" text-anchor="middle" font-family="monospace" font-size="26" font-weight="700" fill="#16241C">${escapeHtml(pkg.seal)}</text>
      <text x="300" y="84" text-anchor="middle" font-family="sans-serif" font-size="16" fill="#4B5E53">${escapeHtml(batch?.name || pkg.batchId)}</text>
      <g transform="translate(80,108) scale(1.6)">${qr.createSvgTag({ cellSize: 5, margin: 4, scalable: false }).replace(/<\/?svg[^>]*>/g, '')}</g>
      <text x="300" y="616" text-anchor="middle" font-family="monospace" font-size="18" fill="#16241C">${escapeHtml(pkg.id)} · ${escapeHtml(pkg.batchId)}</text>
      <text x="300" y="648" text-anchor="middle" font-family="sans-serif" font-size="18" fill="#165B3D">${escapeHtml(formatQuantity(pkg.quantity, batch?.unit ?? 0))}</text>
      <text x="300" y="684" text-anchor="middle" font-family="sans-serif" font-size="13" fill="#67786D">AgriChain · Hadramout Product Traceability</text>
    </svg>`
  };
}

export function openQrLabelDialog(pkg, batch, navigate) {
  const { verifyUrl, svgTag, printableSvg } = generatePackageSealSvg(pkg, batch);
  openDialog({
    kicker: 'Tamper-Evident Package QR Label',
    title: pkg.seal,
    bodyHtml: `
      <p style="margin:0;color:var(--text-secondary)">
        ${escapeHtml(pkg.id)} · ${escapeHtml(pkg.batchId)} · ${escapeHtml(formatQuantity(pkg.quantity, batch?.unit ?? 0))}
      </p>
      <div class="qr-preview-frame">${svgTag}</div>
      <div class="form-field">
        <label for="seal-qr-url">Verification Link</label>
        <input id="seal-qr-url" readonly value="${escapeHtml(verifyUrl)}" class="mono" />
        <span class="field-hint">QR links identify the registry record; always inspect the physical tamper-evident seal.</span>
      </div>
      <div class="form-actions" style="margin-top:4px">
        <button type="button" class="btn btn-primary" id="qr-download-svg">Download Seal Label (.svg)</button>
        <button type="button" class="btn btn-secondary" id="qr-preview-consumer">Preview Consumer View</button>
      </div>
    `,
    onMount(dialog) {
      dialog.querySelector('#qr-download-svg').onclick = () => {
        downloadTextFile(`${pkg.seal}-label.svg`, printableSvg, 'image/svg+xml;charset=utf-8');
        showToast(`Downloaded ${pkg.seal}-label.svg`);
      };
      dialog.querySelector('#qr-preview-consumer').onclick = () => {
        dialog.close();
        navigate(`verify/${encodeURIComponent(pkg.seal)}`);
      };
    }
  });
}

// --- CERTIFIER WORKSPACE ---
export function renderCertifierWorkspace(host, tab, { rerender, navigate }) {
  const state = getLedgerState();
  const actor = getActiveWallet('certifier');
  if (!actor) {
    host.innerHTML = '';
    return;
  }
  const actorLc = actor.toLowerCase();
  const version = getConnectionInfo().version || 5;
  const myBatches = state.batches.filter(
    (b) =>
      b.farmerWallet.toLowerCase() !== actorLc &&
      (b.certifierWallet.toLowerCase() === actorLc ||
        (!b.certifierWallet && (!b.review?.certifierWallet || b.review.certifierWallet.toLowerCase() === actorLc)))
  );
  const myCerts = state.certs.filter(
    (c) =>
      myBatches.some((b) => b.id === c.batchId) ||
      (c.issuedBy && c.issuedBy.toLowerCase() === actorLc)
  );
  const heldPackages = state.packages.filter(
    (p) => p.onHold && !p.cancelled && myBatches.some((b) => b.id === p.batchId)
  );

  if (tab === 'certificates') {
    host.innerHTML = `
      <div class="panel">
        <div class="panel-header">
          <div>
            <span class="kicker">Issued Digital Certificates</span>
            <h2>Certification Registry</h2>
            <p>Active, superseded, and revoked certificates issued by your organization.</p>
          </div>
        </div>
        ${myCerts.length ? `
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Cert ID</th>
                  <th>Batch</th>
                  <th>Type</th>
                  <th>Issuing Body</th>
                  <th>Expiry</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                ${myCerts.map((c) => `
                  <tr>
                    <td class="mono"><strong>${escapeHtml(c.id)}</strong></td>
                    <td class="mono">${escapeHtml(c.batchId)}</td>
                    <td>${escapeHtml(c.certType)}</td>
                    <td>${escapeHtml(c.body)}</td>
                    <td class="mono">${escapeHtml(c.expiry)}</td>
                    <td>
                      <span class="status-label ${c.status === 'Active' ? 'is-valid' : 'is-error'}">
                        ${c.status === 'Active' ? '\u2713 Active' : `\u2715 ${escapeHtml(c.status)}`}
                      </span>
                    </td>
                    <td>
                      ${c.status === 'Active'
                        ? `<button type="button" class="btn btn-danger btn-sm" data-revoke-cert="${escapeHtml(c.id)}">Revoke</button>`
                        : `<button type="button" class="btn btn-ghost btn-sm" data-verify-batch="${escapeHtml(c.batchId)}">View</button>`}
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        ` : '<div class="empty-box"><p>No certificates issued by this wallet yet.</p></div>'}
      </div>
    `;
    host.querySelectorAll('[data-revoke-cert]').forEach((btn) => {
      btn.onclick = async () => {
        btn.disabled = true;
        try {
          const tx = await revokeCertificate(btn.dataset.revokeCert);
          recordTxModal(`Revoked ${btn.dataset.revokeCert}`, tx);
          rerender();
        } catch (err) {
          showToast(err.message);
        } finally {
          btn.disabled = false;
        }
      };
    });
    host.querySelectorAll('[data-verify-batch]').forEach((btn) => {
      btn.onclick = () => navigate(`verify/${encodeURIComponent(btn.dataset.verifyBatch)}`);
    });
    return;
  }

  // Default: compliance inspection & certificate issuance
  const reviewable = myBatches.filter((b) => !b.packing.cancelled);
  const packagers = getStakeholdersByRole('packager', true);
  const certifiable = myBatches.filter(
    (b) => b.review.status === 'Approved' && !getActiveCertificate(b.id) && (version <= 3 || b.assurance === 0 || b.packing.packed)
  );

  host.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-card"><span>Assigned Batches</span><strong class="tabular">${myBatches.length}</strong><small>Under your inspection</small></div>
      <div class="kpi-card"><span>Awaiting Review</span><strong class="tabular">${myBatches.filter((b) => b.review.status === 'Pending').length}</strong><small>Preliminary compliance</small></div>
      <div class="kpi-card"><span>Ready to Certify</span><strong class="tabular">${certifiable.length}</strong><small>Approved &amp; ready for cert</small></div>
      <div class="kpi-card"><span>Packages on Hold</span><strong class="tabular">${heldPackages.length}</strong><small>Discrepancy queue</small></div>
    </div>

    <div class="panel">
      <div class="panel-header">
        <div>
          <span class="kicker">Step 01 \u00b7 Compliance Inspection</span>
          <h2>Review Batch Compliance</h2>
          <p>For Controlled batches, preliminary approval assigns the packhouse so facility receipt and sealing can proceed.</p>
        </div>
      </div>
      <form id="cert-review-form">
        <div class="form-grid">
          <div class="form-field">
            <label for="rev-batch">Select Batch</label>
            <select id="rev-batch" required>
              <option value="">Choose assigned batch</option>
              ${reviewable.map((b) => `<option value="${escapeHtml(b.id)}">${escapeHtml(b.id)} \u00b7 ${escapeHtml(b.name)} (${escapeHtml(b.review.status)})</option>`).join('')}
            </select>
          </div>
          <div class="form-field">
            <label for="rev-decision">Inspection Decision</label>
            <select id="rev-decision" required>
              <option value="Approved">Approved</option>
              <option value="Changes requested">Request Changes</option>
            </select>
          </div>
          <div class="form-field full" id="rev-packager-wrap" style="display:none">
            <label for="rev-packager">Assigned Packhouse (Controlled Assurance)</label>
            <select id="rev-packager">
              <option value="">Select active packager</option>
              ${packagers.map((pk) => `<option value="${escapeHtml(pk.address)}">${escapeHtml(pk.name)} (${escapeHtml(shortHash(pk.address, 6, 4))})</option>`).join('')}
            </select>
            <span class="field-hint">Required on-chain before a Controlled batch can be received and sealed at a packhouse.</span>
          </div>
          <div class="form-field full" id="rev-batch-preview"></div>
          <div class="form-field full">
            <label for="rev-notes">Inspection Notes</label>
            <textarea id="rev-notes" placeholder="Document input verification, harvest evidence, or requested corrections." required></textarea>
          </div>
        </div>
        <div class="form-actions">
          <button type="submit" class="btn btn-primary">Record Inspection Decision</button>
        </div>
      </form>
    </div>

    <div class="panel">
      <div class="panel-header">
        <div>
          <span class="kicker">Step 02 \u00b7 Final Digital Certificate</span>
          <h2>Issue Certificate</h2>
          <p>${version <= 3
            ? 'Approved batches (Controlled & Standard) can be certified immediately after compliance inspection so sealing can proceed.'
            : 'Controlled batches require Packager sealing before certification. Standard batches can be certified immediately after approval.'}</p>
        </div>
      </div>
      <form id="cert-issue-form">
        <div class="form-grid">
          <div class="form-field">
            <label for="cert-batch">Approved Batch</label>
            <select id="cert-batch" required>
              <option value="">Select eligible batch</option>
              ${certifiable.map((b) => `<option value="${escapeHtml(b.id)}">${escapeHtml(b.id)} \u00b7 ${escapeHtml(b.name)}</option>`).join('')}
            </select>
            <span class="field-hint">${certifiable.length ? 'Showing batches ready for final certificate issuance.' : 'No batches are currently awaiting final certification.'}</span>
          </div>
          <div class="form-field">
            <label for="cert-type">Certificate Type</label>
            <select id="cert-type" required>
              <option value="Geographical Indication (GI)">Geographical Indication (GI)</option>
              <option value="Organic & Single-Origin">Organic &amp; Single-Origin</option>
              <option value="Food Safety & Oasis Origin">Food Safety &amp; Oasis Origin</option>
              <option value="Fair Trade Harvest">Fair Trade Harvest</option>
            </select>
          </div>
          <div class="form-field">
            <label for="cert-body">Issuing Authority</label>
            <input id="cert-body" value="${escapeHtml(getStakeholderByAddress(actor)?.name || 'Yemen Organic & GI Certifiers')}" required />
          </div>
          <div class="form-field">
            <label for="cert-expiry">Valid Until</label>
            <input id="cert-expiry" type="date" min="${todayISO()}" required />
          </div>
          <div class="form-field">
            <label for="cert-file">Inspection Evidence (Optional)</label>
            <input id="cert-file" type="file" accept=".pdf,.png,.jpg,.jpeg,.txt" />
          </div>
          <div class="form-field">
            <label for="cert-notes">Certificate Remarks</label>
            <input id="cert-notes" placeholder="Lab testing summary or pollen/moisture verification" />
          </div>
        </div>
        <div id="cert-plan-check" style="margin-top:12px"></div>
        <div class="form-actions">
          <button type="submit" class="btn btn-primary" ${certifiable.length ? '' : 'disabled'}>Issue Digital Certificate</button>
        </div>
      </form>
    </div>

    ${heldPackages.length ? `
      <div class="panel">
        <div class="panel-header">
          <div>
            <span class="kicker">Discrepancy Resolution</span>
            <h2>Packages on Hold (${heldPackages.length})</h2>
            <p>Review reported seal or quantity mismatches and either resume custody or permanently cancel the package.</p>
          </div>
        </div>
        <form id="cert-resolve-form">
          <div class="form-grid">
            <div class="form-field">
              <label for="res-pkg">Held Package</label>
              <select id="res-pkg" required>
                ${heldPackages.map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.seal)} (${escapeHtml(p.id)}) — ${escapeHtml(p.issueNotes)}</option>`).join('')}
              </select>
            </div>
            <div class="form-field">
              <label for="res-outcome">Resolution Action</label>
              <select id="res-outcome">
                <option value="resume">Clear Hold &amp; Resume Custody</option>
                <option value="cancel">Cancel Package Permanently</option>
              </select>
            </div>
            <div class="form-field full">
              <label for="res-notes">Resolution Evidence Notes</label>
              <textarea id="res-notes" placeholder="Explain physical re-inspection outcome." required></textarea>
            </div>
          </div>
          <div class="form-actions">
            <button type="submit" class="btn btn-primary">Record Hold Resolution</button>
          </div>
        </form>
      </div>
    ` : ''}
  `;

  const revSelect = host.querySelector('#rev-batch');
  const revPreview = host.querySelector('#rev-batch-preview');
  const revPackagerWrap = host.querySelector('#rev-packager-wrap');
  const revPackagerSel = host.querySelector('#rev-packager');
  const updateRevPreview = () => {
    const b = myBatches.find((x) => x.id === revSelect.value);
    if (!b) {
      revPreview.innerHTML = '';
      if (revPackagerWrap) revPackagerWrap.style.display = 'none';
      return;
    }
    if (revPackagerWrap && revPackagerSel) {
      revPackagerWrap.style.display = b.assurance === 1 ? 'flex' : 'none';
      if (b.assurance === 1) {
        revPackagerSel.value = b.packagerWallet || packagers[0]?.address || '';
      }
    }
    const planText = b.producerPlan.map((g) => `${g.count} \u00d7 ${g.size} (${g.kind})`).join(', ');
    revPreview.innerHTML = `
      <div class="notice-banner">
        <div>
          <strong>${escapeHtml(b.name)}</strong> · ${escapeHtml(formatQuantity(b.quantity, b.unit))} · ${b.assurance === 1 ? 'Controlled' : 'Standard'}
          <div style="font-size:13px;color:var(--text-secondary);margin-top:4px">
            Inputs: ${b.inputIds.length ? escapeHtml(b.inputIds.join(', ')) : `None (${escapeHtml(b.noExternalReason)})`} · Plan: ${escapeHtml(planText)}
          </div>
        </div>
      </div>
    `;
  };
  revSelect.onchange = updateRevPreview;

  const certSelect = host.querySelector('#cert-batch');
  const planCheck = host.querySelector('#cert-plan-check');
  certSelect.onchange = () => {
    const b = myBatches.find((x) => x.id === certSelect.value);
    if (!b) {
      planCheck.innerHTML = '';
      return;
    }
    const matched = planMatchesPackages(b);
    planCheck.innerHTML = `
      <div class="notice-banner ${matched ? 'is-valid' : 'is-error'}">
        <span>${matched ? '\u2713 Sealed packages match the producer\u2019s declared packaging plan.' : '! Package quantities differ from producer plan.'}</span>
      </div>
    `;
  };

  host.querySelector('#cert-review-form').onsubmit = async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button[type="submit"]');
    const orig = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Recording...';
    try {
      const tx = await submitBatchReview({
        batchId: revSelect.value,
        decision: host.querySelector('#rev-decision').value,
        notes: host.querySelector('#rev-notes').value,
        packagerWallet: revPackagerSel?.value || ''
      });
      recordTxModal(`Inspection Recorded (${revSelect.value})`, tx);
      rerender();
    } catch (err) {
      showToast(err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = orig;
    }
  };

  host.querySelector('#cert-issue-form').onsubmit = async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button[type="submit"]');
    const orig = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Issuing...';
    try {
      const file = host.querySelector('#cert-file').files?.[0];
      const { id, tx } = await issueCertificate({
        batchId: certSelect.value,
        certType: host.querySelector('#cert-type').value,
        body: host.querySelector('#cert-body').value,
        expiry: host.querySelector('#cert-expiry').value,
        notes: host.querySelector('#cert-notes').value,
        evidenceName: file?.name || 'certificate-evidence.pdf',
        evidenceFile: file || null
      });
      recordTxModal(`Issued ${id}`, tx);
      rerender();
    } catch (err) {
      showToast(err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = orig;
    }
  };

  const resForm = host.querySelector('#cert-resolve-form');
  if (resForm) {
    resForm.onsubmit = async (e) => {
      e.preventDefault();
      const btn = resForm.querySelector('button[type="submit"]');
      btn.disabled = true;
      try {
        const tx = await resolvePackageHold({
          packageId: host.querySelector('#res-pkg').value,
          cancelPackage: host.querySelector('#res-outcome').value === 'cancel',
          notes: host.querySelector('#res-notes').value
        });
        recordTxModal('Package Hold Resolved', tx);
        rerender();
      } catch (err) {
        showToast(err.message);
      } finally {
        btn.disabled = false;
      }
    };
  }
}

// --- PACKAGER WORKSPACE ---
export function renderPackagerWorkspace(host, tab, { rerender }) {
  const state = getLedgerState();
  const actor = getActiveWallet('packager');
  if (!actor) {
    host.innerHTML = '';
    return;
  }
  const actorLc = actor.toLowerCase();
  const version = getConnectionInfo().version || 5;
  const controlledBatches = state.batches.filter(
    (b) =>
      b.assurance === 1 &&
      !b.packing.cancelled &&
      (!b.packagerWallet || b.packagerWallet.toLowerCase() === actorLc)
  );

  const toReceive = controlledBatches.filter(
    (b) => b.review.status === 'Approved' && !b.packing.received
  );
  const toSeal = controlledBatches.filter(
    (b) =>
      b.review.status === 'Approved' &&
      b.packing.received &&
      !b.packing.packed &&
      (version >= 4 || Boolean(getActiveCertificate(b.id)))
  );
  const toRelease = controlledBatches.filter(
    (b) => b.packing.packed && !b.packing.released && Boolean(getActiveCertificate(b.id))
  );

  host.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-card"><span>Awaiting Receipt</span><strong class="tabular">${toReceive.length}</strong><small>Approved by certifier</small></div>
      <div class="kpi-card"><span>Ready to Seal</span><strong class="tabular">${toSeal.length}</strong><small>Received at packhouse</small></div>
      <div class="kpi-card"><span>Ready to Release</span><strong class="tabular">${toRelease.length}</strong><small>Certified &amp; sealed</small></div>
      <div class="kpi-card"><span>Active Actor</span><strong style="font-size:15px;padding-top:6px">${escapeHtml(getStakeholderByAddress(actor)?.name || 'Packhouse')}</strong><small>Controlled facility</small></div>
    </div>

    <div class="panel">
      <div class="panel-header">
        <div>
          <span class="kicker">Step 01 · Facility Intake</span>
          <h2>Confirm Batch Receipt at Packhouse</h2>
          <p>Verify that physical harvest quantity received matches the approved batch declaration.</p>
        </div>
      </div>
      <form id="pk-receive-form">
        <div class="form-grid">
          <div class="form-field">
            <label for="pk-rec-batch">Approved Batch</label>
            <select id="pk-rec-batch" required>
              <option value="">Choose approved batch</option>
              ${toReceive.map((b) => `<option value="${escapeHtml(b.id)}">${escapeHtml(b.id)} \u00b7 ${escapeHtml(b.name)} (${escapeHtml(formatQuantity(b.quantity, b.unit))})</option>`).join('')}
            </select>
          </div>
          <div class="form-field">
            <label for="pk-rec-qty">Measured Received Quantity</label>
            <input id="pk-rec-qty" type="number" step="0.001" min="0.001" placeholder="Enter exact measured quantity" required />
          </div>
        </div>
        <div class="form-actions">
          <button type="submit" class="btn btn-primary" ${toReceive.length ? '' : 'disabled'}>Confirm Facility Receipt</button>
        </div>
      </form>
    </div>

    <div class="panel">
      <div class="panel-header">
        <div>
          <span class="kicker">Step 02 \u00b7 Serialized Sealing</span>
          <h2>Seal &amp; Package Controlled Batch</h2>
          <p>${version <= 3
            ? 'Registry V3 requires an active digital certificate from the Certifier before serialized sealing. Select an eligible received batch below.'
            : 'Package quantities load from the producer\u2019s packaging plan. Assign a unique alphanumeric seal to each unit.'}</p>
        </div>
      </div>
      <form id="pk-seal-form">
        <div class="form-grid">
          <div class="form-field full">
            <label for="pk-seal-batch">Received Batch Ready to Seal</label>
            <select id="pk-seal-batch" required>
              <option value="">Choose received batch</option>
              ${toSeal.map((b) => `<option value="${escapeHtml(b.id)}">${escapeHtml(b.id)} \u00b7 ${escapeHtml(b.name)} (${escapeHtml(formatQuantity(b.quantity, b.unit))})</option>`).join('')}
            </select>
          </div>
          <div class="form-field full" id="pk-rows-host"></div>
          <div class="form-field full">
            <label for="pk-notes">Sealing &amp; Packaging Notes</label>
            <textarea id="pk-notes" placeholder="Container material, vacuum seal check, and lot verification notes." required></textarea>
          </div>
          <div class="form-field full">
            <label class="check-label">
              <input type="checkbox" id="pk-custody-confirm" />
              <span>I confirm controlled physical custody and that every seal number matches the physical tamper-evident label.</span>
            </label>
          </div>
        </div>
        <div class="form-actions">
          <button type="submit" class="btn btn-primary" ${toSeal.length ? '' : 'disabled'}>Record Sealed Packages</button>
        </div>
      </form>
    </div>

    <div class="panel">
      <div class="panel-header">
        <div>
          <span class="kicker">Step 03 · Logistics Release</span>
          <h2>Release Certified Packages</h2>
          <p>Only sealed batches with an active digital certificate can be released for transporter collection.</p>
        </div>
      </div>
      ${toRelease.length ? `
        <div class="table-wrap">
          <table>
            <thead><tr><th>Batch</th><th>Product</th><th style="text-align:right">Total Qty</th><th>Packages</th><th>Action</th></tr></thead>
            <tbody>
              ${toRelease.map((b) => `
                <tr>
                  <td class="mono"><strong>${escapeHtml(b.id)}</strong></td>
                  <td>${escapeHtml(b.name)}</td>
                  <td class="num-cell">${escapeHtml(formatQuantity(b.quantity, b.unit))}</td>
                  <td class="tabular">${getBatchPackages(b.id).length} sealed</td>
                  <td><button type="button" class="btn btn-primary btn-sm" data-release-batch="${escapeHtml(b.id)}">Release for Pickup</button></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      ` : '<div class="empty-box"><p style="margin:0">No sealed batches awaiting certification &amp; release right now.</p></div>'}
    </div>
  `;

  host.querySelector('#pk-receive-form').onsubmit = async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      const tx = await receiveBatchAtFacility({
        batchId: host.querySelector('#pk-rec-batch').value,
        receivedQty: host.querySelector('#pk-rec-qty').value
      });
      recordTxModal('Facility Receipt Confirmed', tx);
      rerender();
    } catch (err) {
      showToast(err.message);
    } finally {
      btn.disabled = false;
    }
  };

  let sealRows = [];
  const sealBatchSelect = host.querySelector('#pk-seal-batch');
  const rowsHost = host.querySelector('#pk-rows-host');

  const drawSealRows = () => {
    const b = toSeal.find((x) => x.id === sealBatchSelect.value);
    if (!b) {
      rowsHost.innerHTML = '<p class="field-hint">Select a received batch above to populate package sealing rows.</p>';
      return;
    }
    rowsHost.innerHTML = `
      <div class="package-rows-list">
        ${sealRows.map((r, idx) => `
          <div class="package-row-item">
            <div class="form-field">
              <label>Container</label>
              <input value="${escapeHtml(r.kind)}" readonly />
            </div>
            <div class="form-field">
              <label>Quantity (${b.unit === 1 ? 'L' : b.unit === 2 ? 'items' : 'kg'})</label>
              <input type="number" step="0.001" data-pk-qty="${idx}" value="${escapeHtml(r.quantity)}" required />
            </div>
            <div class="form-field">
              <label>Unique Seal Code</label>
              <input data-pk-seal="${idx}" value="${escapeHtml(r.seal)}" placeholder="e.g. HAD-HONEY-005" class="mono" required />
            </div>
            <button type="button" class="btn btn-ghost btn-sm" data-pk-remove="${idx}" ${sealRows.length <= 1 ? 'disabled' : ''}>Remove</button>
          </div>
        `).join('')}
      </div>
      <div class="form-actions" style="margin-top:10px">
        <button type="button" class="btn btn-secondary btn-sm" id="pk-add-row">Add Package Row</button>
      </div>
    `;
    rowsHost.querySelectorAll('[data-pk-qty]').forEach((el) => {
      el.oninput = () => { sealRows[Number(el.dataset.pkQty)].quantity = el.value; };
    });
    rowsHost.querySelectorAll('[data-pk-seal]').forEach((el) => {
      el.oninput = () => { sealRows[Number(el.dataset.pkSeal)].seal = el.value.toUpperCase(); };
    });
    rowsHost.querySelectorAll('[data-pk-remove]').forEach((el) => {
      el.onclick = () => {
        sealRows.splice(Number(el.dataset.pkRemove), 1);
        drawSealRows();
      };
    });
    rowsHost.querySelector('#pk-add-row').onclick = () => {
      sealRows.push({ kind: 'Package', quantity: '', seal: '' });
      drawSealRows();
    };
  };

  sealBatchSelect.onchange = () => {
    const b = toSeal.find((x) => x.id === sealBatchSelect.value);
    if (b) {
      const prefix = b.category === 'Honey' ? 'HAD-HONEY' : b.category === 'Coffee' ? 'HAD-COFFEE' : 'HAD-DATES';
      let n = state.packages.length + 1;
      sealRows = [];
      for (const g of b.producerPlan) {
        for (let i = 0; i < g.count; i++) {
          sealRows.push({
            kind: g.kind,
            quantity: String(g.size),
            seal: `${prefix}-${String(n++).padStart(3, '0')}`
          });
        }
      }
    } else {
      sealRows = [];
    }
    drawSealRows();
  };
  drawSealRows();

  host.querySelector('#pk-seal-form').onsubmit = async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      const tx = await sealPackagesForBatch({
        batchId: sealBatchSelect.value,
        rows: sealRows,
        notes: host.querySelector('#pk-notes').value,
        custodyConfirmed: host.querySelector('#pk-custody-confirm').checked
      });
      recordTxModal('Packages Sealed on Blockchain', tx);
      rerender();
    } catch (err) {
      showToast(err.message);
    } finally {
      btn.disabled = false;
    }
  };

  host.querySelectorAll('[data-release-batch]').forEach((btn) => {
    btn.onclick = async () => {
      btn.disabled = true;
      try {
        const tx = await releasePackedBatch(btn.dataset.releaseBatch);
        recordTxModal(`Released ${btn.dataset.releaseBatch}`, tx);
        rerender();
      } catch (err) {
        showToast(err.message);
      } finally {
        btn.disabled = false;
      }
    };
  });
}

// --- TRANSPORTER WORKSPACE ---
export function renderTransporterWorkspace(host, tab, { rerender }) {
  const state = getLedgerState();
  const actor = getActiveWallet('transporter');
  if (!actor) {
    host.innerHTML = '';
    return;
  }
  const myPackages = state.packages.filter(
    (p) => p.transporterWallet.toLowerCase() === actor.toLowerCase()
  );

  host.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-card"><span>Assigned Packages</span><strong class="tabular">${myPackages.length}</strong><small>Allocated to your fleet</small></div>
      <div class="kpi-card"><span>Ready for Pickup</span><strong class="tabular">${myPackages.filter((p) => p.custody === 0 && !p.onHold && !p.cancelled).length}</strong><small>Awaiting collection</small></div>
      <div class="kpi-card"><span>In Transit</span><strong class="tabular">${myPackages.filter((p) => p.custody === 1 && !p.onHold).length}</strong><small>Active shipments</small></div>
      <div class="kpi-card"><span>Delivered</span><strong class="tabular">${myPackages.filter((p) => p.custody >= 2).length}</strong><small>Handed over to retail</small></div>
    </div>

    <div class="panel">
      <div class="panel-header">
        <div>
          <span class="kicker">Custody &amp; Climate Observations</span>
          <h2>Record Collection, Checkpoints &amp; Delivery</h2>
          <p>On collection, physically inspect the package and type the observed seal. Never confirm mismatched seals—report a discrepancy instead.</p>
        </div>
      </div>

      <form id="tr-checkpoint-form">
        <div class="form-grid">
          <div class="form-field">
            <label for="tr-pkg">Assigned Package</label>
            <select id="tr-pkg" required>
              <option value="">Choose assigned package</option>
              ${myPackages.filter((p) => !p.cancelled && !p.onHold && p.custody < 3).map((p) => {
                const b = state.batches.find((x) => x.id === p.batchId);
                return `<option value="${escapeHtml(p.id)}">${escapeHtml(p.id)} · Expected ${escapeHtml(formatQuantity(p.quantity, b?.unit ?? 0))} (${escapeHtml(getPackageCustodyLabel(p))})</option>`;
              }).join('')}
            </select>
          </div>
          <div class="form-field">
            <label for="tr-action">Checkpoint Action</label>
            <select id="tr-action" required>
              <option value="Collected">Collect from Origin / Packhouse</option>
              <option value="In Transit">Record Transit Checkpoint</option>
              <option value="Delivered">Confirm Final Delivery</option>
            </select>
          </div>

          <div class="form-field full" id="tr-collect-box">
            <div class="form-grid">
              <div class="form-field">
                <label for="tr-observed-seal">Observed Physical Seal (type from package)</label>
                <input id="tr-observed-seal" placeholder="Read seal printed on container" class="mono" autocomplete="off" />
                <span class="field-hint">Intentionally blank—read the physical seal on the package before typing.</span>
              </div>
              <div class="form-field">
                <label for="tr-observed-qty">Measured Package Quantity</label>
                <input id="tr-observed-qty" type="number" step="0.001" placeholder="Measured quantity" />
              </div>
              <div class="form-field full">
                <label class="check-label">
                  <input type="checkbox" id="tr-physical-check" />
                  <span>I inspected the tamper-evident seal and package condition prior to loading.</span>
                </label>
              </div>
            </div>
          </div>

          <div class="form-field">
            <label for="tr-location">Current Location / Hub</label>
            <input id="tr-location" list="hadramout-hubs" placeholder="e.g. Seiyun Cold Hub, Hadramout" required />
            <datalist id="hadramout-hubs">
              <option value="Hadramout Central Packhouse, Seiyun">
              <option value="Shibam Highway Cold Checkpoint">
              <option value="Tarim Regional Depot">
              <option value="Al-Mukalla Port &amp; Distribution Bay">
            </datalist>
          </div>
          <div class="form-field">
            <div class="inline-input-group">
              <div class="form-field" style="flex:1">
                <label for="tr-temp">Temperature (\u00b0C)</label>
                <input id="tr-temp" type="number" step="0.1" min="-50" max="80" placeholder="22.0" required />
              </div>
              <div class="form-field" style="flex:1">
                <label for="tr-hum">Humidity (%)</label>
                <input id="tr-hum" type="number" step="1" min="0" max="100" placeholder="48" required />
              </div>
            </div>
          </div>
        </div>
        <div class="form-actions">
          <button type="submit" class="btn btn-primary">Record Custody Checkpoint</button>
          <button type="button" class="btn btn-danger" id="tr-discrepancy-btn">Report Seal / Qty Discrepancy</button>
        </div>
      </form>
    </div>

    <div class="panel">
      <div class="panel-header">
        <div>
          <span class="kicker">Fleet Queue</span>
          <h2>Assigned Packages &amp; Movement History</h2>
        </div>
      </div>
      ${myPackages.length ? `
        <div class="table-wrap">
          <table>
            <thead><tr><th>Package</th><th>Seal</th><th>Batch</th><th style="text-align:right">Quantity</th><th>Custody</th><th>Checkpoints</th></tr></thead>
            <tbody>
              ${myPackages.map((p) => {
                const b = state.batches.find((x) => x.id === p.batchId);
                return `
                  <tr>
                    <td class="mono">${escapeHtml(p.id)}</td>
                    <td class="mono"><strong>${escapeHtml(p.seal)}</strong></td>
                    <td class="mono">${escapeHtml(p.batchId)}</td>
                    <td class="num-cell">${escapeHtml(formatQuantity(p.quantity, b?.unit ?? 0))}</td>
                    <td>
                      <span class="status-label ${p.onHold || p.cancelled ? 'is-error' : p.custody >= 2 ? 'is-valid' : 'is-warn'}">
                        ${escapeHtml(getPackageCustodyLabel(p))}
                      </span>
                    </td>
                    <td class="tabular">${p.checkpoints.length} logged</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      ` : '<div class="empty-box"><p style="margin:0">No packages assigned to this transporter wallet.</p></div>'}
    </div>
  `;

  const actionSelect = host.querySelector('#tr-action');
  const collectBox = host.querySelector('#tr-collect-box');
  const syncActionUi = () => {
    collectBox.style.display = actionSelect.value === 'Collected' ? 'block' : 'none';
  };
  actionSelect.onchange = syncActionUi;
  syncActionUi();

  host.querySelector('#tr-checkpoint-form').onsubmit = async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      const tx = await recordTransportAction({
        packageId: host.querySelector('#tr-pkg').value,
        action: actionSelect.value,
        observedSeal: host.querySelector('#tr-observed-seal').value,
        observedQty: host.querySelector('#tr-observed-qty').value,
        checked: host.querySelector('#tr-physical-check').checked,
        location: host.querySelector('#tr-location').value,
        temperature: host.querySelector('#tr-temp').value,
        humidity: host.querySelector('#tr-hum').value
      });
      recordTxModal('Transport Checkpoint Recorded', tx);
      rerender();
    } catch (err) {
      showToast(err.message);
    } finally {
      btn.disabled = false;
    }
  };

  host.querySelector('#tr-discrepancy-btn').onclick = () => {
    const pkgId = host.querySelector('#tr-pkg').value;
    if (!pkgId) {
      showToast('Select the affected package first.');
      return;
    }
    openDialog({
      kicker: 'Report Physical Discrepancy',
      title: `Place ${pkgId} on Hold`,
      bodyHtml: `
        <form id="discrepancy-dialog-form">
          <div class="form-field">
            <label for="disc-reason">Discrepancy Details</label>
            <textarea id="disc-reason" placeholder="Describe damaged seal, mismatched seal number, or weight discrepancy." required></textarea>
          </div>
          <div class="form-actions">
            <button type="submit" class="btn btn-danger">Submit Hold Report</button>
          </div>
        </form>
      `,
      onMount(dialog) {
        dialog.querySelector('#discrepancy-dialog-form').onsubmit = async (ev) => {
          ev.preventDefault();
          const sub = dialog.querySelector('button[type="submit"]');
          sub.disabled = true;
          try {
            const tx = await reportPackageDiscrepancy({
              packageId: pkgId,
              role: 'transporter',
              reason: dialog.querySelector('#disc-reason').value
            });
            dialog.close();
            recordTxModal('Package Placed on Hold', tx);
            rerender();
          } catch (err) {
            showToast(err.message);
          } finally {
            sub.disabled = false;
          }
        };
      }
    });
  };
}

// --- RETAILER WORKSPACE ---
export function renderRetailerWorkspace(host, tab, { rerender, navigate }) {
  const state = getLedgerState();
  const actor = getActiveWallet('retailer');
  if (!actor) {
    host.innerHTML = '';
    return;
  }
  const myPackages = state.packages.filter(
    (p) => p.retailerWallet.toLowerCase() === actor.toLowerCase()
  );
  const deliveredPackages = myPackages.filter(
    (p) => p.custody === 2 && !p.onHold && !p.cancelled
  );

  host.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-card"><span>Assigned Packages</span><strong class="tabular">${myPackages.length}</strong><small>Destined for your store</small></div>
      <div class="kpi-card"><span>Ready to Receive</span><strong class="tabular">${deliveredPackages.length}</strong><small>Delivered by transporter</small></div>
      <div class="kpi-card"><span>In Stock / Verified</span><strong class="tabular">${myPackages.filter((p) => p.custody === 3).length}</strong><small>Confirmed retail receipts</small></div>
      <div class="kpi-card"><span>Storefront Outlet</span><strong style="font-size:15px;padding-top:6px">${escapeHtml(getStakeholderByAddress(actor)?.name || 'Retailer')}</strong><small>QR verification ready</small></div>
    </div>

    <div class="panel">
      <div class="panel-header">
        <div>
          <span class="kicker">Retail Handover</span>
          <h2>Confirm Package Receipt</h2>
          <p>Verify the delivered physical seal and quantity before marking a package ready for consumer sale.</p>
        </div>
      </div>

      <form id="rt-receive-form">
        <div class="form-grid">
          <div class="form-field">
            <label for="rt-pkg">Delivered Package</label>
            <select id="rt-pkg" required>
              <option value="">Choose delivered package</option>
              ${deliveredPackages.map((p) => {
                const b = state.batches.find((x) => x.id === p.batchId);
                return `<option value="${escapeHtml(p.id)}">${escapeHtml(p.id)} · Expected ${escapeHtml(formatQuantity(p.quantity, b?.unit ?? 0))}</option>`;
              }).join('')}
            </select>
          </div>
          <div class="form-field">
            <label for="rt-outlet">Retail Outlet &amp; Branch</label>
            <input id="rt-outlet" value="${escapeHtml(getStakeholderByAddress(actor)?.name || '')} \u2014 Al-Mukalla" required />
          </div>
          <div class="form-field">
            <label for="rt-observed-seal">Observed Physical Seal</label>
            <input id="rt-observed-seal" placeholder="Read seal on package" class="mono" autocomplete="off" required />
          </div>
          <div class="form-field">
            <label for="rt-observed-qty">Measured Quantity</label>
            <input id="rt-observed-qty" type="number" step="0.001" placeholder="Measured quantity" required />
          </div>
          <div class="form-field full">
            <label class="check-label">
              <input type="checkbox" id="rt-physical-check" />
              <span>I confirmed the physical tamper-evident seal is intact and matches the entered seal code.</span>
            </label>
          </div>
        </div>
        <div class="form-actions">
          <button type="submit" class="btn btn-primary" ${deliveredPackages.length ? '' : 'disabled'}>Confirm Retail Receipt</button>
          <button type="button" class="btn btn-danger" id="rt-discrepancy-btn" ${deliveredPackages.length ? '' : 'disabled'}>Report Discrepancy</button>
        </div>
      </form>
    </div>

    <div class="panel">
      <div class="panel-header">
        <div>
          <span class="kicker">QR Verification &amp; Shelf Labels</span>
          <h2>Assigned Store Inventory</h2>
          <p>Open any package QR label to preview consumer verification or download a print-ready SVG seal tag.</p>
        </div>
      </div>
      ${myPackages.length ? `
        <div class="table-wrap">
          <table>
            <thead><tr><th>Seal</th><th>Product</th><th style="text-align:right">Quantity</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              ${myPackages.map((p) => {
                const b = state.batches.find((x) => x.id === p.batchId);
                return `
                  <tr>
                    <td class="mono"><strong>${escapeHtml(p.seal)}</strong></td>
                    <td>${escapeHtml(b?.name || p.batchId)}</td>
                    <td class="num-cell">${escapeHtml(formatQuantity(p.quantity, b?.unit ?? 0))}</td>
                    <td>
                      <span class="status-label ${p.onHold || p.cancelled ? 'is-error' : p.custody === 3 ? 'is-valid' : 'is-warn'}">
                        ${escapeHtml(getPackageCustodyLabel(p))}
                      </span>
                    </td>
                    <td>
                      <div style="display:flex;gap:8px;flex-wrap:wrap">
                        <button type="button" class="btn btn-secondary btn-sm" data-open-qr="${escapeHtml(p.id)}">QR Label</button>
                        <button type="button" class="btn btn-ghost btn-sm" data-preview-seal="${escapeHtml(p.seal)}">Consumer View</button>
                      </div>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      ` : '<div class="empty-box"><p style="margin:0">No packages assigned to this retailer wallet.</p></div>'}
    </div>
  `;

  host.querySelector('#rt-receive-form').onsubmit = async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      const tx = await confirmRetailReceipt({
        packageId: host.querySelector('#rt-pkg').value,
        observedSeal: host.querySelector('#rt-observed-seal').value,
        observedQty: host.querySelector('#rt-observed-qty').value,
        checked: host.querySelector('#rt-physical-check').checked,
        outlet: host.querySelector('#rt-outlet').value
      });
      recordTxModal('Retail Receipt Confirmed', tx);
      rerender();
    } catch (err) {
      showToast(err.message);
    } finally {
      btn.disabled = false;
    }
  };

  host.querySelector('#rt-discrepancy-btn').onclick = () => {
    const pkgId = host.querySelector('#rt-pkg').value;
    if (!pkgId) {
      showToast('Select a delivered package first.');
      return;
    }
    openDialog({
      kicker: 'Report Retail Discrepancy',
      title: `Place ${pkgId} on Hold`,
      bodyHtml: `
        <form id="rt-disc-form">
          <div class="form-field">
            <label for="rt-disc-reason">Discrepancy Reason</label>
            <textarea id="rt-disc-reason" placeholder="Describe broken seal, wrong weight, or spoiled contents." required></textarea>
          </div>
          <div class="form-actions">
            <button type="submit" class="btn btn-danger">Place on Hold</button>
          </div>
        </form>
      `,
      onMount(dialog) {
        dialog.querySelector('#rt-disc-form').onsubmit = async (ev) => {
          ev.preventDefault();
          const sub = dialog.querySelector('button[type="submit"]');
          sub.disabled = true;
          try {
            const tx = await reportPackageDiscrepancy({
              packageId: pkgId,
              role: 'retailer',
              reason: dialog.querySelector('#rt-disc-reason').value
            });
            dialog.close();
            recordTxModal('Package Placed on Hold', tx);
            rerender();
          } catch (err) {
            showToast(err.message);
          } finally {
            sub.disabled = false;
          }
        };
      }
    });
  };

  host.querySelectorAll('[data-open-qr]').forEach((btn) => {
    btn.onclick = () => {
      const pkg = state.packages.find((p) => p.id === btn.dataset.openQr);
      const batch = state.batches.find((b) => b.id === pkg?.batchId);
      if (pkg) openQrLabelDialog(pkg, batch, navigate);
    };
  });

  host.querySelectorAll('[data-preview-seal]').forEach((btn) => {
    btn.onclick = () => navigate(`verify/${encodeURIComponent(btn.dataset.previewSeal)}`);
  });
}
