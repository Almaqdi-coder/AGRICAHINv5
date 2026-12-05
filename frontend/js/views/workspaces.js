import {
  ROLE_META,
  assignPackageLogistics,
  connectLiveWallet,
  getActiveCertificate,
  getActiveWallet,
  getBatchPackages,
  getConnectionInfo,
  getLedgerState,
  getPackageCustodyLabel,
  getSessionIdentity,
  getStakeholderByAddress,
  getStakeholdersByRole,
  hasRoleAccess,
  recordInput,
  refreshLiveLedger,
  registerBatch,
  registerStakeholder,
  releasePackedBatch,
  reportPackageDiscrepancy,
  resetLedger,
  sealPackagesForBatch,
  selectLiveRegistry,
  setLedgerMode,
  signInPreviewRole,
  signOutPreviewRole,
  switchLiveWallet,
  toggleStakeholderRole
} from '../ledger.js';
import {
  escapeHtml,
  formatDateTime,
  formatQuantity,
  openDialog,
  shortHash,
  showToast,
  todayISO
} from '../utils.js';
import {
  renderCertifierWorkspace,
  renderPackagerWorkspace,
  renderRetailerWorkspace,
  renderTransporterWorkspace
} from './workspaces-ops.js';

const ROLE_TABS = {
  admin: [
    { id: 'overview', label: 'Stakeholders & Register' },
    { id: 'activity', label: 'Network Activity' }
  ],
  supplier: [
    { id: 'inputs', label: 'Input Records' },
    { id: 'linked', label: 'Linked Batches' }
  ],
  farmer: [
    { id: 'batches', label: 'My Batches & Packaging' },
    { id: 'register', label: 'Register New Batch' },
    { id: 'conditions', label: 'Shipment Conditions' }
  ],
  certifier: [
    { id: 'compliance', label: 'Inspection & Certify' },
    { id: 'certificates', label: 'Issued Certificates' }
  ],
  packager: [
    { id: 'operations', label: 'Receive, Seal & Release' }
  ],
  transporter: [
    { id: 'shipments', label: 'Custody & Checkpoints' }
  ],
  retailer: [
    { id: 'receipts', label: 'Receipts & QR Labels' }
  ]
};

const QUICK_GUIDES = {
  admin: [
    'Register supply-chain organizations with their 0x wallet address and role.',
    'Deactivate or reactivate an existing role using the confirmation dialog—historical records remain preserved.',
    'Review recent blockchain events across all batches.'
  ],
  supplier: [
    'Select the recipient producer wallet before recording agricultural inputs or apiary equipment.',
    'Quantity units adjust automatically for bee colonies, equipment, or liquid treatments.',
    'Share the generated INP code with the producer so they can link it to their harvest batch.'
  ],
  farmer: [
    'Use Register New Batch to log coffee, honey, or dates through the 4-step guided form (drafts save automatically).',
    'Select Controlled (organisation packed) or Standard (producer packed) and verify your packaging plan matches total quantity.',
    'Once packages are sealed and certified, assign independent Transporter and Retailer wallets per package.'
  ],
  certifier: [
    'Inspect pending batches and record Approved or Request Changes with clear evidence notes.',
    'For Controlled batches, wait for Packager sealing before issuing the final digital certificate.',
    'Resolve any packages placed on hold due to physical seal or quantity discrepancies.'
  ],
  packager: [
    'Confirm physical receipt of approved Controlled batches by verifying the exact received quantity.',
    'Apply unique alphanumeric seals matching the producer\u2019s declared packaging plan.',
    'Release sealed packages only after the Certifier issues the final digital certificate.'
  ],
  transporter: [
    'Select your assigned package and physically check its tamper-evident seal before collection.',
    'Type the observed seal number directly from the package—never confirm a mismatch.',
    'Record temperature (\u00b0C) and humidity (%) observations at collection, transit hubs, and delivery.'
  ],
  retailer: [
    'Verify the delivered package seal and measured quantity before confirming retail receipt.',
    'Generate high-contrast QR verification labels or download print-ready SVG seal tags.',
    'Preview the exact Consumer Verification page consumers see when scanning the seal.'
  ]
};

function txDialog(title, tx) {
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

// --- ADMIN WORKSPACE ---
function renderAdminWorkspace(host, tab, { rerender }) {
  const state = getLedgerState();

  if (tab === 'activity') {
    const events = [...state.transactions].sort((a, b) => b.blockNumber - a.blockNumber).slice(0, 25);
    host.innerHTML = `
      <div class="panel">
        <div class="panel-header">
          <div>
            <span class="kicker">Network Audit Log</span>
            <h2>Recent Blockchain Activity</h2>
            <p>Confirmed events across all stakeholders, batches, and sealed packages.</p>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Block</th><th>Event</th><th>Reference</th><th>Summary</th><th>Timestamp</th></tr></thead>
            <tbody>
              ${events.map((e) => `
                <tr>
                  <td class="mono">#${e.blockNumber}</td>
                  <td><strong>${escapeHtml(e.eventName)}</strong></td>
                  <td class="mono">${escapeHtml(e.reference)}</td>
                  <td>${escapeHtml(e.summary)}</td>
                  <td class="mono" style="font-size:12px">${escapeHtml(formatDateTime(e.timestamp))}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
    return;
  }

  host.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-card"><span>Stakeholders</span><strong class="tabular">${state.stakeholders.length}</strong><small>${state.stakeholders.filter((s) => s.active).length} active accounts</small></div>
      <div class="kpi-card"><span>Registered Batches</span><strong class="tabular">${state.batches.length}</strong><small>Across coffee, honey, dates</small></div>
      <div class="kpi-card"><span>Sealed Packages</span><strong class="tabular">${state.packages.length}</strong><small>Tracked by unique seal</small></div>
      <div class="kpi-card"><span>Block Height</span><strong class="tabular">#${state.blockHeight}</strong><small>AgriChainRegistry v5</small></div>
    </div>

    <div class="panel">
      <div class="panel-header">
        <div>
          <span class="kicker">New Participant</span>
          <h2>Register Stakeholder</h2>
          <p>Grant write-access permissions for a specific supply-chain role.</p>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" id="admin-gen-addr">Generate Sample Address</button>
      </div>
      <form id="admin-reg-form">
        <div class="form-grid">
          <div class="form-field">
            <label for="adm-name">Organization / Participant Name</label>
            <input id="adm-name" placeholder="e.g. Wadi Hadramout Growers Co-op" required />
          </div>
          <div class="form-field">
            <label for="adm-addr">Ethereum Address</label>
            <input id="adm-addr" class="mono" placeholder="0x..." required />
          </div>
          <div class="form-field full">
            <label for="adm-role">Assigned Supply-Chain Role</label>
            <select id="adm-role" required>
              <option value="">Select role</option>
              <option value="supplier">Input Supplier</option>
              <option value="farmer">Producer</option>
              <option value="certifier">Certifier</option>
              <option value="packager">Packager</option>
              <option value="transporter">Transporter</option>
              <option value="retailer">Retailer</option>
            </select>
          </div>
        </div>
        <div class="form-actions">
          <button type="submit" class="btn btn-primary">Register on Blockchain</button>
        </div>
      </form>
    </div>

    <div class="panel">
      <div class="panel-header">
        <div>
          <span class="kicker">Directory &amp; Access Control</span>
          <h2>Registered Stakeholders</h2>
          <p>Deactivating a role pauses new write actions without deleting historical records.</p>
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Organization</th>
              <th>Wallet</th>
              <th>Role</th>
              <th>Status</th>
              <th>Block</th>
              <th>Access Control</th>
            </tr>
          </thead>
          <tbody>
            ${state.stakeholders.map((s) => `
              <tr>
                <td><strong>${escapeHtml(s.name)}</strong></td>
                <td class="mono">${escapeHtml(shortHash(s.address, 8, 6))}</td>
                <td>${escapeHtml(ROLE_META[s.role]?.label || s.role)}</td>
                <td>
                  <span class="status-label ${s.active ? 'is-valid' : 'is-error'}">
                    ${s.active ? '\u2713 Active' : '\u2715 Inactive'}
                  </span>
                </td>
                <td class="mono">#${s.block}</td>
                <td>
                  ${s.role === 'admin'
                    ? '<span style="font-size:12px;color:var(--text-muted)">Primary Authority</span>'
                    : `<button type="button" class="btn ${s.active ? 'btn-danger' : 'btn-secondary'} btn-sm" data-toggle-wallet="${escapeHtml(s.address)}">${s.active ? 'Deactivate' : 'Reactivate'}</button>`}
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  host.querySelector('#admin-gen-addr').onclick = () => {
    const hex = Array.from({ length: 40 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
    host.querySelector('#adm-addr').value = '0x' + hex;
  };

  host.querySelector('#admin-reg-form').onsubmit = async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button[type="submit"]');
    const orig = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Submitting...';
    try {
      const tx = await registerStakeholder({
        name: host.querySelector('#adm-name').value,
        address: host.querySelector('#adm-addr').value,
        role: host.querySelector('#adm-role').value
      });
      txDialog('Stakeholder Registered', tx);
      rerender();
    } catch (err) {
      showToast(err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = orig;
    }
  };

  host.querySelectorAll('[data-toggle-wallet]').forEach((btn) => {
    btn.onclick = () => {
      const s = getStakeholderByAddress(btn.dataset.toggleWallet);
      if (!s) return;
      const impacted = state.batches.filter(
        (b) => !b.packing.released && [b.farmerWallet, b.certifierWallet, b.packagerWallet].some(
          (w) => w.toLowerCase() === s.address.toLowerCase()
        )
      ).length;

      openDialog({
        kicker: 'Confirm Role Access Change',
        title: `${s.active ? 'Deactivate' : 'Reactivate'} ${ROLE_META[s.role]?.label}`,
        bodyHtml: `
          <p style="margin:0;color:var(--text-secondary)">
            Account: <strong>${escapeHtml(s.name)}</strong> (<code class="mono">${escapeHtml(shortHash(s.address, 8, 6))}</code>)
          </p>
          <div class="notice-banner ${s.active ? 'is-warn' : 'is-valid'}">
            <span>${impacted > 0
              ? `${impacted} active unfinished batch(es) reference this wallet. Deactivating blocks pending actions until reactivated.`
              : 'No unfinished batches are blocked by this change. Historical records remain intact.'}</span>
          </div>
          <label class="check-label">
            <input type="checkbox" id="adm-role-ack" />
            <span>I reviewed the impacted assignments and confirm this access change.</span>
          </label>
          <div class="form-actions" style="margin-top:4px">
            <button type="button" class="btn ${s.active ? 'btn-danger' : 'btn-primary'}" id="adm-role-confirm">${s.active ? 'Deactivate Role' : 'Reactivate Role'}</button>
          </div>
        `,
        onMount(dialog) {
          dialog.querySelector('#adm-role-confirm').onclick = async () => {
            if (!dialog.querySelector('#adm-role-ack').checked) {
              showToast('Check the review confirmation box first.');
              return;
            }
            const confirmBtn = dialog.querySelector('#adm-role-confirm');
            confirmBtn.disabled = true;
            try {
              const tx = await toggleStakeholderRole(s.address);
              dialog.close();
              txDialog(`Role ${s.active ? 'Deactivated' : 'Reactivated'}`, tx);
              rerender();
            } catch (err) {
              showToast(err.message);
            } finally {
              confirmBtn.disabled = false;
            }
          };
        }
      });
    };
  });
}

// --- INPUT SUPPLIER WORKSPACE ---
function renderSupplierWorkspace(host, tab, { rerender }) {
  const state = getLedgerState();
  const actor = getActiveWallet('supplier');
  if (!actor) {
    host.innerHTML = '';
    return;
  }
  const myInputs = state.inputs.filter(
    (i) => i.supplierWallet.toLowerCase() === actor.toLowerCase()
  );
  const producers = getStakeholdersByRole('farmer', true);
  const linkedBatches = state.batches.filter((b) =>
    b.inputIds.some((id) => myInputs.some((i) => i.id === id))
  );

  if (tab === 'linked') {
    host.innerHTML = `
      <div class="panel">
        <div class="panel-header">
          <div>
            <span class="kicker">Downstream Traceability</span>
            <h2>Production Batches Using Your Inputs</h2>
          </div>
        </div>
        ${linkedBatches.length ? `
          <div class="table-wrap">
            <table>
              <thead><tr><th>Batch ID</th><th>Product</th><th>Linked Inputs</th><th>Harvest Date</th><th>Review Status</th></tr></thead>
              <tbody>
                ${linkedBatches.map((b) => `
                  <tr>
                    <td class="mono"><strong>${escapeHtml(b.id)}</strong></td>
                    <td>${escapeHtml(b.name)}</td>
                    <td class="mono">${escapeHtml(b.inputIds.join(', '))}</td>
                    <td class="mono">${escapeHtml(b.harvest)}</td>
                    <td>${escapeHtml(b.review.status)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        ` : '<div class="empty-box"><p style="margin:0">No production batches have linked your inputs yet.</p></div>'}
      </div>
    `;
    return;
  }

  host.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-card"><span>Supplied Inputs</span><strong class="tabular">${myInputs.length}</strong><small>Recorded by your wallet</small></div>
      <div class="kpi-card"><span>Linked Batches</span><strong class="tabular">${linkedBatches.length}</strong><small>Using your INP codes</small></div>
      <div class="kpi-card"><span>Compliant Lots</span><strong class="tabular">${myInputs.filter((i) => i.compliance === 'Compliant').length}</strong><small>Verified compliance</small></div>
      <div class="kpi-card"><span>Active Producers</span><strong class="tabular">${producers.length}</strong><small>Eligible recipients</small></div>
    </div>

    <div class="panel">
      <div class="panel-header">
        <div>
          <span class="kicker">New Input Declaration</span>
          <h2>Record Agricultural Input</h2>
          <p>Log fertilisers, bio-treatments, or apiary supplies and assign them to an active producer.</p>
        </div>
      </div>

      <form id="sup-input-form">
        <div class="form-grid">
          <div class="form-field">
            <label for="inp-type">Input Type</label>
            <select id="inp-type" required>
              <option value="Organic Fertiliser">Organic Fertiliser</option>
              <option value="Soil Conditioner">Soil Conditioner</option>
              <option value="Bio-Pesticide">Bio-Pesticide</option>
              <option value="Bee colony">Bee colony</option>
              <option value="Supplemental bee feed">Supplemental bee feed</option>
              <option value="Hive treatment">Hive treatment</option>
              <option value="Beehive equipment">Beehive equipment</option>
            </select>
          </div>
          <div class="form-field">
            <label for="inp-product">Product / Material Name</label>
            <input id="inp-product" placeholder="e.g. Organic Terraced Humus Blend" required />
          </div>
          <div class="form-field">
            <label for="inp-qty">Quantity Supplied</label>
            <div class="inline-input-group">
              <input id="inp-qty" type="number" step="0.001" min="0.001" placeholder="50" required />
              <select id="inp-unit" aria-label="Unit">
                <option value="0">Kilograms (kg)</option>
                <option value="1">Litres (L)</option>
                <option value="2">Individual items</option>
              </select>
            </div>
          </div>
          <div class="form-field">
            <label for="inp-date">Supply Date</label>
            <input id="inp-date" type="date" max="${todayISO()}" value="${todayISO()}" required />
          </div>
          <div class="form-field">
            <label for="inp-farmer">Recipient Producer</label>
            <select id="inp-farmer" required>
              <option value="">Select active producer</option>
              ${producers.map((p) => `<option value="${escapeHtml(p.address)}">${escapeHtml(p.name)} (${escapeHtml(shortHash(p.address, 6, 4))})</option>`).join('')}
            </select>
          </div>
          <div class="form-field">
            <label for="inp-field">Destination Farm / Apiary</label>
            <input id="inp-field" placeholder="e.g. Wadi Do\u2019an Apiary Sector C" required />
          </div>
          <div class="form-field">
            <label for="inp-compliance">Compliance Status</label>
            <select id="inp-compliance">
              <option value="Compliant">Compliant</option>
              <option value="Pending Inspection">Pending Inspection</option>
            </select>
          </div>
          <div class="form-field">
            <label for="inp-file">Supplier Evidence (Optional)</label>
            <input id="inp-file" type="file" accept=".pdf,.png,.jpg,.jpeg,.txt" />
          </div>
          <div class="form-field full">
            <label for="inp-notes">Specification Notes</label>
            <textarea id="inp-notes" placeholder="Batch composition, organic certification reference, or handling instructions."></textarea>
          </div>
        </div>
        <div class="form-actions">
          <button type="submit" class="btn btn-primary">Record Input on Blockchain</button>
        </div>
      </form>
    </div>

    <div class="panel">
      <div class="panel-header">
        <div>
          <span class="kicker">Registry</span>
          <h2>Recorded Inputs</h2>
        </div>
      </div>
      ${myInputs.length ? `
        <div class="table-wrap">
          <table>
            <thead><tr><th>Code</th><th>Type</th><th>Product</th><th style="text-align:right">Qty</th><th>Recipient</th><th>Compliance</th><th>CID</th></tr></thead>
            <tbody>
              ${myInputs.map((i) => `
                <tr>
                  <td class="mono"><strong>${escapeHtml(i.id)}</strong></td>
                  <td>${escapeHtml(i.type)}</td>
                  <td>${escapeHtml(i.product)}</td>
                  <td class="num-cell">${escapeHtml(formatQuantity(i.qty, i.unit))}</td>
                  <td>${escapeHtml(getStakeholderByAddress(i.farmerWallet)?.name || shortHash(i.farmerWallet))}</td>
                  <td><span class="status-label is-valid">\u2713 ${escapeHtml(i.compliance)}</span></td>
                  <td class="mono">${escapeHtml(shortHash(i.cid, 8, 5))}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      ` : '<div class="empty-box"><p style="margin:0">No inputs recorded by this wallet yet.</p></div>'}
    </div>
  `;

  const typeSel = host.querySelector('#inp-type');
  const unitSel = host.querySelector('#inp-unit');
  typeSel.onchange = () => {
    if (['Bee colony', 'Beehive equipment'].includes(typeSel.value)) unitSel.value = '2';
    else if (typeSel.value === 'Hive treatment') unitSel.value = '1';
    else unitSel.value = '0';
  };

  host.querySelector('#sup-input-form').onsubmit = async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button[type="submit"]');
    const orig = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Recording...';
    try {
      const file = host.querySelector('#inp-file').files?.[0];
      const { id, tx } = await recordInput({
        type: typeSel.value,
        product: host.querySelector('#inp-product').value,
        qty: host.querySelector('#inp-qty').value,
        unit: unitSel.value,
        date: host.querySelector('#inp-date').value,
        farmerWallet: host.querySelector('#inp-farmer').value,
        field: host.querySelector('#inp-field').value,
        compliance: host.querySelector('#inp-compliance').value,
        notes: host.querySelector('#inp-notes').value,
        evidenceName: file?.name || 'supplier-declaration.txt',
        evidenceFile: file || null
      });
      txDialog(`Input Recorded (${id})`, tx);
      rerender();
    } catch (err) {
      showToast(err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = orig;
    }
  };
}

// --- PRODUCER (FARMER) WORKSPACE ---
const DRAFT_KEY_PREFIX = 'agrichain_batch_draft_';

function renderProducerWorkspace(host, tab, { rerender, setTab, navigate }) {
  const state = getLedgerState();
  const actor = getActiveWallet('farmer');
  if (!actor) {
    host.innerHTML = '';
    return;
  }
  const myBatches = state.batches.filter(
    (b) => b.farmerWallet.toLowerCase() === actor.toLowerCase()
  );
  const myInputs = state.inputs.filter(
    (i) => i.farmerWallet.toLowerCase() === actor.toLowerCase()
  );
  const myPackages = state.packages.filter((p) =>
    myBatches.some((b) => b.id === p.batchId)
  );

  if (tab === 'register') {
    const certifiers = getStakeholdersByRole('certifier', true);
    const draftKey = DRAFT_KEY_PREFIX + actor.toLowerCase();
    let draft = {
      step: 0,
      category: 'Honey',
      name: '',
      variety: '',
      details: '',
      quantity: '',
      unit: '1',
      harvest: todayISO(),
      location: 'Wadi Do\u2019an, Hadramout, Yemen',
      gi: 'Wadi Do\u2019an Sidr GI Zone',
      inputIds: [],
      noExternalInputs: false,
      noExternalReason: '',
      assurance: '1',
      certifierWallet: certifiers[0]?.address || '',
      plan: [{ kind: 'Jar', size: '', count: '1' }],
      photoDataUrl: ''
    };
    let selectedPhotoFile = null;
    try {
      const saved = JSON.parse(localStorage.getItem(draftKey));
      if (saved && typeof saved === 'object') draft = { ...draft, ...saved };
    } catch {
      // ignore invalid draft
    }

    const saveDraft = () => {
      try {
        localStorage.setItem(draftKey, JSON.stringify(draft));
      } catch {
        // ignore quota
      }
    };

    const drawWizard = () => {
      const stepNames = ['Product & Photo', 'Quantity & Origin', 'Inputs & Certifier', 'Packaging Plan'];
      const unitTxt = draft.unit === '1' ? 'L' : draft.unit === '2' ? 'items' : 'kg';
      const planTotal = draft.plan.reduce((sum, r) => sum + (Number(r.size) || 0) * (Number(r.count) || 0), 0);
      const batchQty = Number(draft.quantity) || 0;
      const planMatches = batchQty > 0 && Math.abs(planTotal - batchQty) < 1e-6;

      host.innerHTML = `
        <div class="panel">
          <div class="panel-header">
            <div>
              <span class="kicker">Guided Batch Registration</span>
              <h2>Register Harvest Batch</h2>
              <p>Your form entries auto-save locally per producer wallet until submitted to the blockchain.</p>
            </div>
            <button type="button" class="btn btn-ghost btn-sm" id="wiz-clear-draft">Clear Draft</button>
          </div>

          <div class="wizard-steps">
            ${stepNames.map((label, i) => `
              <button type="button" class="wizard-step-btn ${draft.step === i ? 'is-active' : ''}" data-wiz-step="${i}">
                <span>Step 0${i + 1}</span>
                <strong>${label}</strong>
              </button>
            `).join('')}
          </div>

          <div id="wiz-body">
            ${draft.step === 0 ? `
              <div class="form-grid">
                <div class="form-field">
                  <label for="bat-cat">Produce Category</label>
                  <select id="bat-cat">
                    <option value="Honey" ${draft.category === 'Honey' ? 'selected' : ''}>Honey</option>
                    <option value="Coffee" ${draft.category === 'Coffee' ? 'selected' : ''}>Coffee</option>
                    <option value="Dates" ${draft.category === 'Dates' ? 'selected' : ''}>Dates</option>
                  </select>
                </div>
                <div class="form-field">
                  <label for="bat-name">Batch Title</label>
                  <input id="bat-name" value="${escapeHtml(draft.name)}" placeholder="e.g. Wadi Do\u2019an Autumn Sidr Lot 09" />
                </div>
                <div class="form-field">
                  <label for="bat-variety">Cultivar / Variety</label>
                  <input id="bat-variety" value="${escapeHtml(draft.variety)}" placeholder="e.g. Monofloral Sidr / Udaini Arabica" />
                </div>
                <div class="form-field">
                  <label for="bat-photo">Batch Photo (Optional, JPG/PNG \u2264 5 MB)</label>
                  <div class="photo-upload-row">
                    <input id="bat-photo" type="file" accept="image/png,image/jpeg" style="flex:1" />
                    ${draft.photoDataUrl ? `<img src="${draft.photoDataUrl}" class="photo-thumb" alt="Batch preview" /><button type="button" class="btn btn-ghost btn-sm" id="bat-photo-remove">Remove</button>` : ''}
                  </div>
                  <span class="field-hint">Uploaded photos appear on verification pages labelled as producer-provided.</span>
                </div>
                <div class="form-field full">
                  <label for="bat-details">Production &amp; Quality Notes</label>
                  <textarea id="bat-details" placeholder="Harvest method, moisture level, drying beds, or floral source.">${escapeHtml(draft.details)}</textarea>
                </div>
              </div>
            ` : ''}

            ${draft.step === 1 ? `
              <div class="form-grid">
                <div class="form-field">
                  <label for="bat-qty">Total Batch Quantity</label>
                  <div class="inline-input-group">
                    <input id="bat-qty" type="number" step="0.001" min="0.001" value="${escapeHtml(draft.quantity)}" placeholder="40" />
                    <select id="bat-unit" aria-label="Unit">
                      <option value="0" ${draft.unit === '0' ? 'selected' : ''}>Kilograms (kg)</option>
                      ${draft.category === 'Honey' ? `<option value="1" ${draft.unit === '1' ? 'selected' : ''}>Litres (L)</option>` : ''}
                      <option value="2" ${draft.unit === '2' ? 'selected' : ''}>Individual items</option>
                    </select>
                  </div>
                </div>
                <div class="form-field">
                  <label for="bat-harvest">Harvest / Production Date</label>
                  <input id="bat-harvest" type="date" max="${todayISO()}" value="${escapeHtml(draft.harvest)}" />
                </div>
                <div class="form-field">
                  <label for="bat-location">Origin Location</label>
                  <input id="bat-location" list="hadramout-origins" value="${escapeHtml(draft.location)}" placeholder="e.g. Wadi Do\u2019an, Hadramout, Yemen" />
                  <datalist id="hadramout-origins">
                    <option value="Wadi Do\u2019an, Hadramout, Yemen">
                    <option value="Al Mukalla, Hadramout, Yemen">
                    <option value="Seiyun, Hadramout, Yemen">
                    <option value="Tarim, Hadramout, Yemen">
                    <option value="Shibam, Hadramout, Yemen">
                    <option value="Haraz Highlands, Yemen">
                  </datalist>
                </div>
                <div class="form-field">
                  <label for="bat-gi">Geographical Indication (GI) Zone</label>
                  <input id="bat-gi" value="${escapeHtml(draft.gi)}" placeholder="e.g. Wadi Do\u2019an Sidr GI Zone" />
                </div>
              </div>
            ` : ''}

            ${draft.step === 2 ? `
              <div class="form-grid">
                <div class="form-field full">
                  <label>Linked Supplier Inputs (supplied to your wallet)</label>
                  ${myInputs.length ? `
                    <div style="display:grid;gap:8px;margin-top:4px">
                      ${myInputs.map((i) => `
                        <label class="check-label">
                          <input type="checkbox" data-inp-check="${escapeHtml(i.id)}" ${draft.inputIds.includes(i.id) ? 'checked' : ''} ${draft.noExternalInputs ? 'disabled' : ''} />
                          <span><strong class="mono">${escapeHtml(i.id)}</strong> · ${escapeHtml(i.product)} (${escapeHtml(formatQuantity(i.qty, i.unit))})</span>
                        </label>
                      `).join('')}
                    </div>
                  ` : '<p class="field-hint">No external supplier inputs recorded for your wallet yet.</p>'}
                </div>

                <div class="form-field full">
                  <label class="check-label">
                    <input type="checkbox" id="bat-no-ext" ${draft.noExternalInputs ? 'checked' : ''} />
                    <span>No external agricultural inputs were used for this harvest</span>
                  </label>
                </div>

                ${draft.noExternalInputs ? `
                  <div class="form-field full">
                    <label for="bat-no-ext-reason">Reason for No External Inputs</label>
                    <textarea id="bat-no-ext-reason" placeholder="e.g. Established native colonies with zero purchased feed or chemical treatments.">${escapeHtml(draft.noExternalReason)}</textarea>
                  </div>
                ` : ''}

                <div class="form-field">
                  <label for="bat-assurance">Assurance &amp; Packaging Route</label>
                  <select id="bat-assurance">
                    <option value="1" ${draft.assurance === '1' ? 'selected' : ''}>Controlled — Organisation Packed (Packhouse)</option>
                    <option value="0" ${draft.assurance === '0' ? 'selected' : ''}>Standard — Producer Packed</option>
                  </select>
                </div>

                <div class="form-field">
                  <label for="bat-certifier">Assigned Certifier</label>
                  <select id="bat-certifier">
                    ${certifiers.map((c) => `<option value="${escapeHtml(c.address)}" ${draft.certifierWallet === c.address ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('')}
                  </select>
                </div>
              </div>
            ` : ''}

            ${draft.step === 3 ? `
              <div>
                <p style="margin:0 0 12px;color:var(--text-secondary);font-size:14px">
                  Define the container sizes and counts for your declared batch quantity (<strong>${escapeHtml(draft.quantity || '0')} ${unitTxt}</strong>). Packhouse sealing must reconcile to this exact plan.
                </p>
                <div class="package-rows-list">
                  ${draft.plan.map((row, idx) => `
                    <div class="package-row-item">
                      <div class="form-field">
                        <label>Container</label>
                        <select data-plan-kind="${idx}">
                          ${['Jar', 'Bag', 'Bottle', 'Box', 'Container'].map((k) => `<option value="${k}" ${row.kind === k ? 'selected' : ''}>${k}</option>`).join('')}
                        </select>
                      </div>
                      <div class="form-field">
                        <label>Size per Unit (${unitTxt})</label>
                        <input type="number" step="0.001" min="0.001" data-plan-size="${idx}" value="${escapeHtml(row.size)}" placeholder="20" />
                      </div>
                      <div class="form-field">
                        <label>Package Count</label>
                        <input type="number" step="1" min="1" data-plan-count="${idx}" value="${escapeHtml(row.count)}" placeholder="2" />
                      </div>
                      <button type="button" class="btn btn-ghost btn-sm" data-plan-del="${idx}" ${draft.plan.length <= 1 ? 'disabled' : ''}>Remove</button>
                    </div>
                  `).join('')}
                </div>
                <div class="form-actions" style="margin-top:12px">
                  <button type="button" class="btn btn-secondary btn-sm" id="wiz-add-plan-row">Add Container Group</button>
                </div>
                <div id="wiz-plan-banner" class="notice-banner ${planMatches ? 'is-valid' : 'is-warn'}" style="margin-top:16px">
                  <span>Planned total: <strong class="tabular">${planTotal} ${unitTxt}</strong> vs Batch quantity: <strong class="tabular">${batchQty} ${unitTxt}</strong></span>
                  <span>${planMatches ? '\u2713 Totals match' : 'Adjust sizes or counts to match'}</span>
                </div>
              </div>
            ` : ''}
          </div>

          <div class="form-actions" style="justify-content:space-between;border-top:1px solid var(--border-hairline);padding-top:18px">
            <button type="button" class="btn btn-secondary" id="wiz-prev" ${draft.step === 0 ? 'disabled' : ''}>Previous Step</button>
            <div style="display:flex;gap:10px">
              ${draft.step < 3
                ? '<button type="button" class="btn btn-primary" id="wiz-next">Continue \u2192</button>'
                : '<button type="button" class="btn btn-primary" id="wiz-submit">Submit Batch to Blockchain</button>'}
            </div>
          </div>
        </div>
      `;

      // Bind step fields
      host.querySelectorAll('[data-wiz-step]').forEach((btn) => {
        btn.onclick = () => {
          draft.step = Number(btn.dataset.wizStep);
          saveDraft();
          drawWizard();
        };
      });

      host.querySelector('#wiz-clear-draft').onclick = () => {
        localStorage.removeItem(draftKey);
        rerender();
      };

      if (draft.step === 0) {
        host.querySelector('#bat-cat').onchange = (e) => {
          draft.category = e.target.value;
          if (draft.category !== 'Honey' && draft.unit === '1') draft.unit = '0';
          saveDraft();
        };
        host.querySelector('#bat-name').oninput = (e) => { draft.name = e.target.value; saveDraft(); };
        host.querySelector('#bat-variety').oninput = (e) => { draft.variety = e.target.value; saveDraft(); };
        host.querySelector('#bat-details').oninput = (e) => { draft.details = e.target.value; saveDraft(); };
        host.querySelector('#bat-photo').onchange = (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          if (!['image/jpeg', 'image/png'].includes(file.type) || file.size > 5 * 1024 * 1024) {
            showToast('Choose a JPG or PNG image under 5 MB.');
            return;
          }
          selectedPhotoFile = file;
          const reader = new FileReader();
          reader.onload = () => {
            draft.photoDataUrl = String(reader.result || '');
            saveDraft();
            drawWizard();
          };
          reader.readAsDataURL(file);
        };
        const rm = host.querySelector('#bat-photo-remove');
        if (rm) {
          rm.onclick = () => {
            selectedPhotoFile = null;
            draft.photoDataUrl = '';
            saveDraft();
            drawWizard();
          };
        }
      }

      if (draft.step === 1) {
        host.querySelector('#bat-qty').oninput = (e) => { draft.quantity = e.target.value; saveDraft(); };
        host.querySelector('#bat-unit').onchange = (e) => { draft.unit = e.target.value; saveDraft(); };
        host.querySelector('#bat-harvest').onchange = (e) => { draft.harvest = e.target.value; saveDraft(); };
        host.querySelector('#bat-location').oninput = (e) => { draft.location = e.target.value; saveDraft(); };
        host.querySelector('#bat-gi').oninput = (e) => { draft.gi = e.target.value; saveDraft(); };
      }

      if (draft.step === 2) {
        host.querySelectorAll('[data-inp-check]').forEach((cb) => {
          cb.onchange = () => {
            const id = cb.dataset.inpCheck;
            if (cb.checked && !draft.inputIds.includes(id)) draft.inputIds.push(id);
            else draft.inputIds = draft.inputIds.filter((x) => x !== id);
            saveDraft();
          };
        });
        host.querySelector('#bat-no-ext').onchange = (e) => {
          draft.noExternalInputs = e.target.checked;
          if (draft.noExternalInputs) draft.inputIds = [];
          saveDraft();
          drawWizard();
        };
        const reasonEl = host.querySelector('#bat-no-ext-reason');
        if (reasonEl) reasonEl.oninput = (e) => { draft.noExternalReason = e.target.value; saveDraft(); };
        host.querySelector('#bat-assurance').onchange = (e) => { draft.assurance = e.target.value; saveDraft(); };
        host.querySelector('#bat-certifier').onchange = (e) => { draft.certifierWallet = e.target.value; saveDraft(); };
      }

      if (draft.step === 3) {
        const refreshPlanBanner = () => {
          const total = draft.plan.reduce((sum, r) => sum + (Number(r.size) || 0) * (Number(r.count) || 0), 0);
          const ok = batchQty > 0 && Math.abs(total - batchQty) < 1e-6;
          const banner = host.querySelector('#wiz-plan-banner');
          if (!banner) return;
          banner.className = `notice-banner ${ok ? 'is-valid' : 'is-warn'}`;
          banner.innerHTML = `<span>Planned total: <strong class="tabular">${total} ${unitTxt}</strong> vs Batch quantity: <strong class="tabular">${batchQty} ${unitTxt}</strong></span><span>${ok ? '\u2713 Totals match' : 'Adjust sizes or counts to match'}</span>`;
        };
        host.querySelectorAll('[data-plan-kind]').forEach((el) => {
          el.onchange = () => { draft.plan[Number(el.dataset.planKind)].kind = el.value; saveDraft(); };
        });
        host.querySelectorAll('[data-plan-size]').forEach((el) => {
          el.oninput = () => { draft.plan[Number(el.dataset.planSize)].size = el.value; saveDraft(); refreshPlanBanner(); };
        });
        host.querySelectorAll('[data-plan-count]').forEach((el) => {
          el.oninput = () => { draft.plan[Number(el.dataset.planCount)].count = el.value; saveDraft(); refreshPlanBanner(); };
        });
        host.querySelectorAll('[data-plan-del]').forEach((el) => {
          el.onclick = () => {
            draft.plan.splice(Number(el.dataset.planDel), 1);
            saveDraft();
            drawWizard();
          };
        });
        host.querySelector('#wiz-add-plan-row').onclick = () => {
          draft.plan.push({ kind: 'Jar', size: '', count: '1' });
          saveDraft();
          drawWizard();
        };
      }

      host.querySelector('#wiz-prev').onclick = () => {
        if (draft.step > 0) {
          draft.step -= 1;
          saveDraft();
          drawWizard();
        }
      };

      const nextBtn = host.querySelector('#wiz-next');
      if (nextBtn) {
        nextBtn.onclick = () => {
          draft.step += 1;
          saveDraft();
          drawWizard();
        };
      }

      const submitBtn = host.querySelector('#wiz-submit');
      if (submitBtn) {
        submitBtn.onclick = async () => {
          const orig = submitBtn.textContent;
          submitBtn.disabled = true;
          submitBtn.textContent = 'Submitting...';
          try {
            const { id, tx } = await registerBatch({
              category: draft.category,
              name: draft.name,
              variety: draft.variety,
              quantity: draft.quantity,
              unit: draft.unit,
              harvest: draft.harvest,
              location: draft.location,
              gi: draft.gi,
              details: draft.details,
              inputIds: draft.inputIds,
              noExternalInputs: draft.noExternalInputs,
              noExternalReason: draft.noExternalReason,
              assurance: draft.assurance,
              certifierWallet: draft.certifierWallet,
              producerPlan: draft.plan,
              photoDataUrl: draft.photoDataUrl,
              photoFile: selectedPhotoFile
            });
            localStorage.removeItem(draftKey);
            txDialog(`Batch Registered (${id})`, tx);
            setTab('batches');
          } catch (err) {
            showToast(err.message);
          } finally {
            submitBtn.disabled = false;
            submitBtn.textContent = orig;
          }
        };
      }
    };

    drawWizard();
    return;
  }

  if (tab === 'conditions') {
    host.innerHTML = `
      <div class="panel">
        <div class="panel-header">
          <div>
            <span class="kicker">Shipment Observations (Read-Only)</span>
            <h2>Recorded Package Conditions</h2>
            <p>No live IoT gateway is connected; these are temperature and humidity observations recorded by transporters during collection and checkpoints.</p>
          </div>
        </div>
        <div class="form-field" style="max-width:420px;margin-bottom:20px">
          <label for="cond-pkg-select">Select Package</label>
          <select id="cond-pkg-select">
            <option value="">Choose one of your packages</option>
            ${myPackages.map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.seal)} \u00b7 ${escapeHtml(p.id)}</option>`).join('')}
          </select>
        </div>
        <div id="cond-table-host"></div>
      </div>
    `;
    const sel = host.querySelector('#cond-pkg-select');
    const tblHost = host.querySelector('#cond-table-host');
    const drawCond = () => {
      const pkg = myPackages.find((p) => p.id === sel.value);
      const readings = (pkg?.checkpoints || []).filter((c) => typeof c.temperature === 'number');
      tblHost.innerHTML = readings.length ? `
        <div class="table-wrap">
          <table>
            <thead><tr><th>Checkpoint</th><th>Location</th><th style="text-align:right">Temp (\u00b0C)</th><th style="text-align:right">Humidity (%)</th><th>Recorded</th></tr></thead>
            <tbody>
              ${readings.map((r) => `
                <tr>
                  <td><strong>${escapeHtml(r.action)}</strong></td>
                  <td>${escapeHtml(r.location)}</td>
                  <td class="num-cell">${r.temperature.toFixed(1)}</td>
                  <td class="num-cell">${r.humidity}</td>
                  <td class="mono">${escapeHtml(formatDateTime(r.timestamp))}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      ` : '<div class="empty-box"><p style="margin:0">Select a package above to view its transporter-entered condition observations.</p></div>';
    };
    sel.onchange = drawCond;
    if (myPackages[0]) {
      sel.value = myPackages[0].id;
    }
    drawCond();
    return;
  }

  // Default: My Batches, Standard Packaging, & Logistics Assignment
  const standardReadyToPack = myBatches.filter(
    (b) => b.assurance === 0 && !b.packing.packed && !b.packing.cancelled && Boolean(getActiveCertificate(b.id))
  );
  const standardReadyToRelease = myBatches.filter(
    (b) => b.assurance === 0 && b.packing.packed && !b.packing.released && !b.packing.cancelled && Boolean(getActiveCertificate(b.id))
  );
  const unassignedPackages = myPackages.filter(
    (p) => !p.transporterWallet && !p.cancelled && !p.onHold
  );
  const transporters = getStakeholdersByRole('transporter', true);
  const retailers = getStakeholdersByRole('retailer', true);

  host.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-card"><span>My Batches</span><strong class="tabular">${myBatches.length}</strong><small>Registered by this wallet</small></div>
      <div class="kpi-card"><span>Certified</span><strong class="tabular">${myBatches.filter((b) => Boolean(getActiveCertificate(b.id))).length}</strong><small>Active digital certificates</small></div>
      <div class="kpi-card"><span>Sealed Packages</span><strong class="tabular">${myPackages.length}</strong><small>Across your lots</small></div>
      <div class="kpi-card"><span>Need Assignment</span><strong class="tabular">${unassignedPackages.length}</strong><small>Awaiting carrier &amp; retailer</small></div>
    </div>

    <div class="panel">
      <div class="panel-header">
        <div>
          <span class="kicker">Production Ledger</span>
          <h2>My Registered Batches</h2>
        </div>
        <button type="button" class="btn btn-primary btn-sm" id="fp-open-register">+ Register New Batch</button>
      </div>
      ${myBatches.length ? `
        <div class="table-wrap">
          <table>
            <thead><tr><th>Batch ID</th><th>Product</th><th style="text-align:right">Qty</th><th>Route</th><th>Inspection</th><th>Certificate</th><th>Verify</th></tr></thead>
            <tbody>
              ${myBatches.map((b) => {
                const cert = getActiveCertificate(b.id);
                return `
                  <tr>
                    <td class="mono"><strong>${escapeHtml(b.id)}</strong></td>
                    <td>${escapeHtml(b.name)}</td>
                    <td class="num-cell">${escapeHtml(formatQuantity(b.quantity, b.unit))}</td>
                    <td>${b.assurance === 1 ? 'Controlled' : 'Standard'}</td>
                    <td>${escapeHtml(b.review.status)}</td>
                    <td>
                      <span class="status-label ${cert ? 'is-valid' : 'is-warn'}">
                        ${cert ? `\u2713 ${escapeHtml(cert.id)}` : 'Pending'}
                      </span>
                    </td>
                    <td><button type="button" class="btn btn-ghost btn-sm" data-view-batch="${escapeHtml(b.id)}">Verify \u2192</button></td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      ` : '<div class="empty-box"><p>No batches registered for this producer wallet yet.</p></div>'}
    </div>

    ${standardReadyToPack.length ? `
      <div class="panel">
        <div class="panel-header">
          <div>
            <span class="kicker">Standard Assurance</span>
            <h2>Seal Certified Producer-Packed Batch</h2>
            <p>These Standard batches hold an active certificate and are unlocked for producer sealing.</p>
          </div>
        </div>
        <form id="fp-standard-pack-form">
          <div class="form-grid">
            <div class="form-field">
              <label for="fp-std-batch">Certified Standard Batch</label>
              <select id="fp-std-batch" required>
                ${standardReadyToPack.map((b) => `<option value="${escapeHtml(b.id)}">${escapeHtml(b.id)} \u00b7 ${escapeHtml(b.name)} (${escapeHtml(formatQuantity(b.quantity, b.unit))})</option>`).join('')}
              </select>
            </div>
            <div class="form-field">
              <label for="fp-std-seal">Seal Code (first package)</label>
              <input id="fp-std-seal" class="mono" placeholder="e.g. HAD-DATES-002" required />
            </div>
            <div class="form-field full">
              <label for="fp-std-notes">Packaging Notes</label>
              <input id="fp-std-notes" placeholder="Container & seal notes" required />
            </div>
          </div>
          <div class="form-actions">
            <button type="submit" class="btn btn-primary">Seal &amp; Release Batch</button>
          </div>
        </form>
      </div>
    ` : ''}

    ${standardReadyToRelease.length ? `
      <div class="panel">
        <div class="panel-header">
          <div>
            <span class="kicker">Standard Assurance · Dispatch Release</span>
            <h2>Release Sealed Standard Batch</h2>
            <p>Confirm dispatch release so your assigned transporter can collect the sealed packages.</p>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Batch</th><th>Product</th><th style="text-align:right">Qty</th><th>Action</th></tr></thead>
            <tbody>
              ${standardReadyToRelease.map((b) => `
                <tr>
                  <td class="mono"><strong>${escapeHtml(b.id)}</strong></td>
                  <td>${escapeHtml(b.name)}</td>
                  <td class="num-cell">${escapeHtml(formatQuantity(b.quantity, b.unit))}</td>
                  <td><button type="button" class="btn btn-primary btn-sm" data-std-release="${escapeHtml(b.id)}">Release for Pickup</button></td>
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
          <span class="kicker">Dispatch Assignment</span>
          <h2>Assign Transporter &amp; Retailer per Package</h2>
          <p>Transporter and Retailer must be independent accounts from each other and from the Packager.</p>
        </div>
      </div>

      ${unassignedPackages.length ? `
        <form id="fp-assign-form" style="margin-bottom:20px">
          <div class="form-grid">
            <div class="form-field">
              <label for="fp-asg-pkg">Unassigned Sealed Package</label>
              <select id="fp-asg-pkg" required>
                ${unassignedPackages.map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.seal)} \u00b7 ${escapeHtml(p.batchId)}</option>`).join('')}
              </select>
            </div>
            <div class="form-field">
              <label for="fp-asg-tr">Assigned Transporter</label>
              <select id="fp-asg-tr" required>
                ${transporters.map((t) => `<option value="${escapeHtml(t.address)}">${escapeHtml(t.name)}</option>`).join('')}
              </select>
            </div>
            <div class="form-field">
              <label for="fp-asg-rt">Assigned Retailer</label>
              <select id="fp-asg-rt" required>
                ${retailers.map((r) => `<option value="${escapeHtml(r.address)}">${escapeHtml(r.name)}</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="form-actions">
            <button type="submit" class="btn btn-primary">Assign Package Logistics</button>
          </div>
        </form>
      ` : ''}

      ${myPackages.length ? `
        <div class="table-wrap">
          <table>
            <thead><tr><th>Seal</th><th>Package</th><th>Batch</th><th>Transporter</th><th>Retailer</th><th>Custody</th><th>Issue</th></tr></thead>
            <tbody>
              ${myPackages.map((p) => `
                <tr>
                  <td class="mono"><strong>${escapeHtml(p.seal)}</strong></td>
                  <td class="mono">${escapeHtml(p.id)}</td>
                  <td class="mono">${escapeHtml(p.batchId)}</td>
                  <td>${escapeHtml(getStakeholderByAddress(p.transporterWallet)?.name || 'Unassigned')}</td>
                  <td>${escapeHtml(getStakeholderByAddress(p.retailerWallet)?.name || 'Unassigned')}</td>
                  <td>${escapeHtml(getPackageCustodyLabel(p))}</td>
                  <td>
                    ${!p.cancelled && !p.onHold
                      ? `<button type="button" class="btn btn-ghost btn-sm" data-fp-hold="${escapeHtml(p.id)}">Report Issue</button>`
                      : '<span style="font-size:12px;color:var(--status-error-fg)">Held / Closed</span>'}
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      ` : '<div class="empty-box"><p style="margin:0">No packages created yet.</p></div>'}
    </div>
  `;

  host.querySelector('#fp-open-register').onclick = () => setTab('register');
  host.querySelectorAll('[data-view-batch]').forEach((btn) => {
    btn.onclick = () => navigate(`verify/${encodeURIComponent(btn.dataset.viewBatch)}`);
  });

  const stdForm = host.querySelector('#fp-standard-pack-form');
  if (stdForm) {
    stdForm.onsubmit = async (e) => {
      e.preventDefault();
      const b = standardReadyToPack.find((x) => x.id === host.querySelector('#fp-std-batch').value);
      if (!b) return;
      const btn = stdForm.querySelector('button[type="submit"]');
      btn.disabled = true;
      try {
        let tx = await sealPackagesForBatch({
          batchId: b.id,
          rows: [{ quantity: b.quantity, seal: host.querySelector('#fp-std-seal').value }],
          notes: host.querySelector('#fp-std-notes').value,
          custodyConfirmed: true
        });
        if (getConnectionInfo().isLive) {
          tx = await releasePackedBatch(b.id);
        }
        txDialog('Standard Batch Sealed & Released', tx);
        rerender();
      } catch (err) {
        showToast(err.message);
      } finally {
        btn.disabled = false;
      }
    };
  }

  host.querySelectorAll('[data-std-release]').forEach((btn) => {
    btn.onclick = async () => {
      btn.disabled = true;
      try {
        const tx = await releasePackedBatch(btn.dataset.stdRelease);
        txDialog(`Released ${btn.dataset.stdRelease}`, tx);
        rerender();
      } catch (err) {
        showToast(err.message);
      } finally {
        btn.disabled = false;
      }
    };
  });

  const asgForm = host.querySelector('#fp-assign-form');
  if (asgForm) {
    asgForm.onsubmit = async (e) => {
      e.preventDefault();
      const btn = asgForm.querySelector('button[type="submit"]');
      btn.disabled = true;
      try {
        const tx = await assignPackageLogistics({
          packageId: host.querySelector('#fp-asg-pkg').value,
          transporterWallet: host.querySelector('#fp-asg-tr').value,
          retailerWallet: host.querySelector('#fp-asg-rt').value
        });
        txDialog('Logistics Assigned', tx);
        rerender();
      } catch (err) {
        showToast(err.message);
      } finally {
        btn.disabled = false;
      }
    };
  }

  host.querySelectorAll('[data-fp-hold]').forEach((btn) => {
    btn.onclick = () => {
      const pkgId = btn.dataset.fpHold;
      openDialog({
        kicker: 'Producer Discrepancy Report',
        title: `Place ${pkgId} on Hold`,
        bodyHtml: `
          <form id="fp-hold-form">
            <div class="form-field">
              <label for="fp-hold-reason">Reason</label>
              <textarea id="fp-hold-reason" required placeholder="Explain quality or seal concern."></textarea>
            </div>
            <div class="form-actions">
              <button type="submit" class="btn btn-danger">Submit Hold</button>
            </div>
          </form>
        `,
        onMount(dialog) {
          dialog.querySelector('#fp-hold-form').onsubmit = async (ev) => {
            ev.preventDefault();
            const sub = dialog.querySelector('button[type="submit"]');
            sub.disabled = true;
            try {
              const tx = await reportPackageDiscrepancy({
                packageId: pkgId,
                role: 'farmer',
                reason: dialog.querySelector('#fp-hold-reason').value
              });
              dialog.close();
              txDialog('Package Placed on Hold', tx);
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
  });
}

// --- MAIN WORKSPACE SHELL ---
export function renderWorkspaceView(container, navigate, role = 'farmer') {
  const validRole = ROLE_META[role] ? role : 'farmer';
  const tabs = ROLE_TABS[validRole];
  let activeTab = tabs[0].id;

  const renderAccessGate = (conn, identity, meta) => {
    const activeRoleAccounts = getStakeholdersByRole(validRole, true);
    const heldRoleButtons = identity.roles
      .filter((r) => ROLE_META[r] && r !== validRole)
      .map((r) => `<button type="button" class="btn btn-secondary" data-gate-role="${escapeHtml(r)}">Open ${escapeHtml(ROLE_META[r].label)} Workspace</button>`)
      .join('');

    let kicker = 'Role Access Control';
    let title = `${meta.label} Workspace Locked`;
    let summary = '';
    let bodyHtml = '';
    let actionsHtml = '';

    if (conn.isLive) {
      if (!identity.authenticated) {
        kicker = 'Wallet Authentication Required';
        title = `Connect Wallet for ${meta.label}`;
        summary = `Only wallets granted the active ${meta.label} role on-chain can access this workspace or view its operational records.`;
        actionsHtml = `
          <button type="button" class="btn btn-primary" id="gate-connect-mm">Connect MetaMask</button>
          <button type="button" class="btn btn-secondary" id="gate-home">Return Home</button>
        `;
      } else {
        kicker = 'Access Denied \u00b7 Unauthorized Role';
        title = `${meta.label} Workspace Restricted`;
        const heldLabels = identity.roles.map((r) => ROLE_META[r]?.label || r).join(', ') || 'None (Unregistered or Deactivated)';
        summary = `Your connected wallet does not hold the active ${meta.label} role on the deployed contract.`;
        bodyHtml = `
          <div class="access-gate-meta">
            <div><span>Connected Wallet</span><code class="mono">${escapeHtml(shortHash(identity.address, 10, 8))}</code></div>
            <div><span>Registered Name</span><strong>${escapeHtml(identity.stakeholder?.name || 'Unregistered Wallet')}</strong></div>
            <div><span>On-Chain Roles</span><strong>${escapeHtml(heldLabels)}</strong></div>
            <div><span>Required Role</span><strong>${escapeHtml(meta.label)}</strong></div>
          </div>
        `;
        actionsHtml = `
          ${heldRoleButtons}
          <button type="button" class="btn btn-primary" id="gate-switch-mm">Switch MetaMask Account</button>
          <button type="button" class="btn btn-ghost" id="gate-home">Return Home</button>
        `;
      }
    } else {
      if (!identity.authenticated) {
        kicker = 'Preview Session Sign-In';
        title = `Sign In to ${meta.label} Workspace`;
        summary = `Role isolation is active. Sign in with an active ${meta.label} stakeholder account to access this workspace and its scoped records.`;
        bodyHtml = activeRoleAccounts.length ? `
          <div class="form-field" style="max-width:440px;margin-top:8px">
            <label for="gate-preview-select">Authorized ${escapeHtml(meta.label)} Account</label>
            <select id="gate-preview-select">
              ${activeRoleAccounts.map((acc) => `<option value="${escapeHtml(acc.address)}">${escapeHtml(acc.name)} (${escapeHtml(shortHash(acc.address, 6, 4))})</option>`).join('')}
            </select>
          </div>
        ` : `
          <div class="notice-banner is-error">
            <span>No active ${escapeHtml(meta.label)} account is currently enabled. An Administrator must reactivate this role first.</span>
          </div>
        `;
        actionsHtml = `
          ${activeRoleAccounts.length ? `<button type="button" class="btn btn-primary" id="gate-preview-signin">Sign In as ${escapeHtml(meta.label)}</button>` : ''}
          <button type="button" class="btn btn-secondary" id="gate-retry-live">Connect Live Chain</button>
          <button type="button" class="btn btn-ghost" id="gate-home">Return Home</button>
        `;
      } else {
        kicker = 'Access Denied \u00b7 Unauthorized Role';
        title = `${meta.label} Workspace Restricted`;
        const heldLabels = identity.roles.map((r) => ROLE_META[r]?.label || r).join(', ') || 'Deactivated Account';
        summary = `Your current session cannot access ${meta.label} pages or operational records. Each stakeholder role is strictly isolated.`;
        bodyHtml = `
          <div class="access-gate-meta">
            <div><span>Signed-In Account</span><strong>${escapeHtml(identity.stakeholder?.name || shortHash(identity.address, 8, 6))}</strong></div>
            <div><span>Wallet</span><code class="mono">${escapeHtml(shortHash(identity.address, 10, 8))}</code></div>
            <div><span>Authorized Role</span><strong>${escapeHtml(heldLabels)}</strong></div>
            <div><span>Requested Workspace</span><strong>${escapeHtml(meta.label)}</strong></div>
          </div>
        `;
        actionsHtml = `
          ${heldRoleButtons}
          <button type="button" class="btn btn-primary" id="gate-preview-signout">Sign Out to Switch Role</button>
          <button type="button" class="btn btn-ghost" id="gate-home">Return Home</button>
        `;
      }
    }

    container.innerHTML = `
      <section class="access-gate-panel">
        <div class="access-gate-card">
          <span class="kicker">${escapeHtml(kicker)}</span>
          <h1>${escapeHtml(title)}</h1>
          <p>${escapeHtml(summary)}</p>
          ${bodyHtml}
          <div class="form-actions">${actionsHtml}</div>
        </div>
      </section>
    `;

    container.querySelector('#gate-home')?.addEventListener('click', () => navigate('home'));
    container.querySelectorAll('[data-gate-role]').forEach((btn) => {
      btn.addEventListener('click', () => navigate(`workspace/${btn.dataset.gateRole}`));
    });
    container.querySelector('#gate-connect-mm')?.addEventListener('click', async () => {
      try {
        const res = await connectLiveWallet();
        showToast(`Connected ${shortHash(res.address, 6, 4)}${res.roles.length ? ` (${res.roles.join(', ')})` : ''}`);
        renderShell();
      } catch (err) {
        showToast(err.message);
      }
    });
    container.querySelector('#gate-switch-mm')?.addEventListener('click', async () => {
      try {
        const res = await switchLiveWallet();
        showToast(`Switched to ${shortHash(res.address, 6, 4)}${res.roles.length ? ` (${res.roles.join(', ')})` : ''}`);
        renderShell();
      } catch (err) {
        showToast(err.message);
      }
    });
    container.querySelector('#gate-preview-signin')?.addEventListener('click', () => {
      try {
        const selectedAddr = container.querySelector('#gate-preview-select')?.value;
        signInPreviewRole(selectedAddr);
        showToast(`Signed in to ${meta.label} workspace.`);
        renderShell();
      } catch (err) {
        showToast(err.message);
      }
    });
    container.querySelector('#gate-preview-signout')?.addEventListener('click', () => {
      signOutPreviewRole();
      showToast('Signed out of workspace session.');
      renderShell();
    });
    container.querySelector('#gate-retry-live')?.addEventListener('click', async () => {
      try {
        const info = await setLedgerMode('live');
        showToast(`Connected to Live Chain ${info.chainId}`);
        renderShell();
      } catch (err) {
        showToast(err.message);
      }
    });
  };

  const renderShell = () => {
    const state = getLedgerState();
    const conn = getConnectionInfo();
    const meta = ROLE_META[validRole];
    const identity = getSessionIdentity();
    const authorized = hasRoleAccess(validRole);

    if (!authorized) {
      renderAccessGate(conn, identity, meta);
      return;
    }

    const activeAddr = getActiveWallet(validRole);
    const activeUser = identity.stakeholder || getStakeholderByAddress(activeAddr);
    const switchableRoles = identity.roles.filter((r) => Boolean(ROLE_META[r]));

    container.innerHTML = `
      <div class="workspace-layout">
        <aside class="workspace-sidebar">
          <div class="sidebar-role-header">
            <small>Supply-Chain Role</small>
            <strong>${escapeHtml(meta.label)}</strong>
          </div>

          <nav class="sidebar-nav" aria-label="Workspace sections">
            ${tabs.map((t) => `
              <button type="button" class="sidebar-nav-btn ${activeTab === t.id ? 'is-active' : ''}" data-ws-tab="${t.id}">
                <span>${escapeHtml(t.label)}</span>
              </button>
            `).join('')}
          </nav>

          <div class="sidebar-wallet-box">
            <div class="sidebar-identity">
              <small>Authenticated Account</small>
              <strong>${escapeHtml(activeUser?.name || shortHash(activeAddr, 8, 6))}</strong>
              <code class="mono">${escapeHtml(shortHash(activeAddr, 8, 6))}</code>
            </div>
            ${conn.isLive && conn.configs?.length > 1 ? `
              <label for="ws-registry-select" style="margin-top:8px">Registry Version</label>
              <select id="ws-registry-select">
                ${conn.configs.map((cfg) => `
                  <option value="${escapeHtml(cfg.address)}" ${cfg.address.toLowerCase() === conn.address.toLowerCase() ? 'selected' : ''}>
                    ${escapeHtml(cfg.label || shortHash(cfg.address, 6, 4))}
                  </option>
                `).join('')}
              </select>
            ` : ''}
            ${switchableRoles.length > 1 ? `
              <label for="ws-role-switch" style="margin-top:8px">Authorized Workspaces</label>
              <select id="ws-role-switch">
                ${switchableRoles.map((key) => `
                  <option value="${key}" ${key === validRole ? 'selected' : ''}>${escapeHtml(ROLE_META[key].label)}</option>
                `).join('')}
              </select>
            ` : ''}
          </div>
        </aside>

        <div class="workspace-main">
          <div class="workspace-session-bar">
            <div class="workspace-session-info">
              <div class="meta-line">
                <strong>${escapeHtml(activeUser?.name || shortHash(activeAddr, 8, 6))}</strong>
                <span aria-hidden="true">\u00b7</span>
                <code class="mono">${escapeHtml(shortHash(activeAddr, 8, 6))}</code>
                <span aria-hidden="true">\u00b7</span>
                <span class="status-label is-valid">\u2713 Verified ${escapeHtml(meta.label)}</span>
              </div>
              <span style="font-size:12.5px;color:var(--text-muted)">
                ${conn.isLive
                  ? `Live Chain ${conn.chainId} (${shortHash(conn.address, 6, 4)}) \u00b7 v${conn.version || 5} \u00b7 Block #${state.blockHeight} \u00b7 ${conn.storageInfo?.configured ? 'Pinata IPFS Ready' : 'Local Metadata Ref'}${conn.readOnly ? ' \u00b7 Read-Only Archive' : ''}`
                  : `AgriChainRegistry v${conn.version || 5} \u00b7 Block #${state.blockHeight} \u00b7 Preview Ledger (${escapeHtml(conn.error || 'Hardhat node offline')})`}
              </span>
            </div>

            <div class="workspace-session-actions">
              ${conn.isLive ? `
                <button type="button" class="btn btn-primary btn-sm" id="ws-switch-metamask">Switch Account</button>
                <button type="button" class="btn btn-secondary btn-sm" id="ws-refresh-chain">Refresh Chain</button>
              ` : `
                <button type="button" class="btn btn-secondary btn-sm" id="ws-signout-preview">Sign Out</button>
                <button type="button" class="btn btn-secondary btn-sm" id="ws-retry-live">Connect Live Chain</button>
              `}
              <button type="button" class="btn btn-secondary btn-sm" id="ws-quick-guide">Quick Guide</button>
              <button type="button" class="btn btn-secondary btn-sm" id="ws-open-ledger">Ledger</button>
              ${conn.isLive ? '' : '<button type="button" class="btn btn-ghost btn-sm" id="ws-reset-demo">Reset Data</button>'}
            </div>
          </div>

          <div class="workspace-header-row">
            <div>
              <span class="kicker">${escapeHtml(meta.label)} Workspace</span>
              <h1>${escapeHtml(tabs.find((t) => t.id === activeTab)?.label || meta.label)}</h1>
              <p>${escapeHtml(meta.summary)}</p>
            </div>
          </div>

          <div id="ws-content-host" style="display:flex;flex-direction:column;gap:24px"></div>
        </div>
      </div>
    `;

    container.querySelectorAll('[data-ws-tab]').forEach((btn) => {
      btn.onclick = () => {
        activeTab = btn.dataset.wsTab;
        renderShell();
      };
    });

    const regSel = container.querySelector('#ws-registry-select');
    if (regSel) {
      regSel.onchange = async (e) => {
        try {
          await selectLiveRegistry(e.target.value);
          showToast('Switched registry contract.');
          renderShell();
        } catch (err) {
          showToast(err.message);
        }
      };
    }

    const roleSwitch = container.querySelector('#ws-role-switch');
    if (roleSwitch) {
      roleSwitch.onchange = (e) => {
        navigate(`workspace/${e.target.value}`);
      };
    }

    const switchBtn = container.querySelector('#ws-switch-metamask');
    if (switchBtn) {
      switchBtn.onclick = async () => {
        try {
          const res = await switchLiveWallet();
          showToast(`Switched to ${shortHash(res.address, 6, 4)}${res.roles.length ? ` (${res.roles.join(', ')})` : ''}`);
          renderShell();
        } catch (err) {
          showToast(err.message);
        }
      };
    }

    const signOutBtn = container.querySelector('#ws-signout-preview');
    if (signOutBtn) {
      signOutBtn.onclick = () => {
        signOutPreviewRole();
        showToast('Signed out of workspace session.');
        renderShell();
      };
    }

    const refreshBtn = container.querySelector('#ws-refresh-chain');
    if (refreshBtn) {
      refreshBtn.onclick = async () => {
        try {
          await refreshLiveLedger();
          showToast('Synced latest blocks from chain.');
          renderShell();
        } catch (err) {
          showToast(err.message);
        }
      };
    }

    const retryLiveBtn = container.querySelector('#ws-retry-live');
    if (retryLiveBtn) {
      retryLiveBtn.onclick = async () => {
        try {
          const info = await setLedgerMode('live');
          showToast(`Connected to Live Chain ${info.chainId}`);
          renderShell();
        } catch (err) {
          showToast(err.message);
        }
      };
    }

    container.querySelector('#ws-open-ledger').onclick = () => navigate('ledger');

    const resetBtn = container.querySelector('#ws-reset-demo');
    if (resetBtn) {
      resetBtn.onclick = () => {
        openDialog({
          kicker: 'Reset Sandbox Data',
          title: 'Restore initial Hadramout ledger records?',
          bodyHtml: `
            <p style="margin:0;color:var(--text-secondary)">
              This clears locally created batches, packages, and transactions and restores the default Hadramout demonstration state.
            </p>
            <div class="form-actions" style="margin-top:6px">
              <button type="button" class="btn btn-danger" id="confirm-reset-btn">Confirm Reset</button>
            </div>
          `,
          onMount(dialog) {
            dialog.querySelector('#confirm-reset-btn').onclick = () => {
              resetLedger();
              dialog.close();
              showToast('Ledger restored to initial Hadramout demonstration state.');
              renderShell();
            };
          }
        });
      };
    }

    container.querySelector('#ws-quick-guide').onclick = () => {
      const steps = QUICK_GUIDES[validRole] || [];
      openDialog({
        kicker: `${meta.label} Quick Guide`,
        title: 'Workflow Checklist',
        bodyHtml: `
          <ol style="margin:0;padding-left:20px;display:grid;gap:10px;color:var(--text-secondary)">
            ${steps.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}
          </ol>
        `
      });
    };

    const host = container.querySelector('#ws-content-host');
    const ctx = {
      rerender: renderShell,
      setTab: (nextTab) => {
        activeTab = nextTab;
        renderShell();
      },
      navigate
    };

    if (validRole === 'admin') renderAdminWorkspace(host, activeTab, ctx);
    else if (validRole === 'supplier') renderSupplierWorkspace(host, activeTab, ctx);
    else if (validRole === 'farmer') renderProducerWorkspace(host, activeTab, ctx);
    else if (validRole === 'certifier') renderCertifierWorkspace(host, activeTab, ctx);
    else if (validRole === 'packager') renderPackagerWorkspace(host, activeTab, ctx);
    else if (validRole === 'transporter') renderTransporterWorkspace(host, activeTab, ctx);
    else if (validRole === 'retailer') renderRetailerWorkspace(host, activeTab, ctx);
  };

  renderShell();
}
