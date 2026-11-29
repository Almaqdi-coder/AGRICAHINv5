import {
  getBatchPackages,
  getConnectionInfo,
  getLedgerState,
  getPackageCustodyLabel,
  isPackageValid,
  refreshLiveLedger,
  selectLiveRegistry
} from '../ledger.js';
import {
  escapeHtml,
  formatDateTime,
  formatQuantity,
  openDialog,
  shortHash,
  showToast
} from '../utils.js';

export function renderLedgerView(container, navigate, initialBatchId = '') {
  const state = getLedgerState();
  const conn = getConnectionInfo();
  let selectedBatchId = initialBatchId && state.batches.some((b) => b.id === initialBatchId)
    ? initialBatchId
    : (state.batches[0]?.id || '');
  let filterToSelected = Boolean(initialBatchId);

  container.innerHTML = `
    <section class="container" style="padding-top:36px;padding-bottom:56px">
      <div class="workspace-header-row" style="margin-bottom:24px">
        <div>
          <span class="kicker">Blockchain Inspection · Chain ${conn.chainId} · ${conn.isLive ? 'Live Hardhat RPC' : 'Preview Ledger'}</span>
          <h1>Follow the record. Inspect the proof.</h1>
          <p>
            Review confirmed transactions, block heights, batch packages, and decoded contract event logs recorded by supply-chain participants.
          </p>
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">
          ${conn.isLive && conn.configs?.length > 1 ? `
            <select id="ledger-registry-select" aria-label="Select registry" style="min-height:40px;padding:8px 12px;border:1px solid var(--border-strong);border-radius:var(--radius-sm);background:var(--bg-canvas)">
              ${conn.configs.map((cfg) => `<option value="${escapeHtml(cfg.address)}" ${cfg.address.toLowerCase() === conn.address.toLowerCase() ? 'selected' : ''}>${escapeHtml(cfg.label || shortHash(cfg.address, 6, 4))}</option>`).join('')}
            </select>
          ` : ''}
          ${conn.isLive ? '<button type="button" class="btn btn-secondary" id="ledger-refresh-btn">Refresh Chain</button>' : ''}
          <button type="button" class="btn btn-secondary" id="ledger-open-verify">Open Consumer Verify</button>
        </div>
      </div>

      <div class="kpi-grid" style="margin-bottom:24px">
        <div class="kpi-card">
          <span>Confirmed Block Height</span>
          <strong class="tabular">#${state.blockHeight}</strong>
          <small>${conn.isLive ? `Live RPC · Chain ${conn.chainId}` : `Preview Ledger · Chain ${conn.chainId}`}</small>
        </div>
        <div class="kpi-card">
          <span>Registry Transactions</span>
          <strong class="tabular">${state.transactions.length}</strong>
          <small>${state.batches.length} batches · ${state.packages.length} packages</small>
        </div>
        <div class="kpi-card">
          <span>Registered Stakeholders</span>
          <strong class="tabular">${state.stakeholders.length}</strong>
          <small>${state.stakeholders.filter((s) => s.active).length} active accounts</small>
        </div>
        <div class="kpi-card">
          <span>Deployed Contract</span>
          <strong class="mono" style="font-size:16px;padding-top:6px">${escapeHtml(shortHash(conn.address, 8, 6))}</strong>
          <small>AgriChainRegistry v${conn.version || 5}</small>
        </div>
      </div>

      <div class="panel" style="margin-bottom:24px">
        <div class="panel-header">
          <div>
            <span class="kicker">Batch &amp; Package Inspector</span>
            <h2>Inspect a registered batch</h2>
          </div>
          <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
            <select id="ledger-batch-select" aria-label="Select batch" style="min-height:40px;padding:8px 12px;border:1px solid var(--border-strong);border-radius:var(--radius-sm);background:var(--bg-canvas)">
              ${state.batches.map((b) => `<option value="${escapeHtml(b.id)}" ${b.id === selectedBatchId ? 'selected' : ''}>${escapeHtml(b.id)} \u00b7 ${escapeHtml(b.name)}</option>`).join('')}
            </select>
            <button type="button" class="btn btn-primary btn-sm" id="ledger-verify-batch">Verify in Consumer View</button>
          </div>
        </div>
        <div id="ledger-batch-summary"></div>
      </div>

      <div class="panel">
        <div class="panel-header">
          <div>
            <span class="kicker">Confirmed Contract Activity</span>
            <h2>Transaction History</h2>
            <p>Click any transaction hash to inspect its receipt and decoded event arguments.</p>
          </div>
          <label class="check-label" style="padding:8px 12px">
            <input type="checkbox" id="ledger-filter-batch" ${filterToSelected ? 'checked' : ''} />
            <span>Filter to selected batch</span>
          </label>
        </div>

        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Block</th>
                <th>Contract Event</th>
                <th>Reference</th>
                <th>Summary</th>
                <th>Timestamp</th>
                <th>Receipt</th>
              </tr>
            </thead>
            <tbody id="ledger-tx-body"></tbody>
          </table>
        </div>
      </div>
    </section>
  `;

  const batchSelect = container.querySelector('#ledger-batch-select');
  const filterCheck = container.querySelector('#ledger-filter-batch');
  const summaryHost = container.querySelector('#ledger-batch-summary');
  const txBody = container.querySelector('#ledger-tx-body');

  const openReceipt = (txHash) => {
    const tx = state.transactions.find((t) => t.txHash === txHash);
    if (!tx) return;
    openDialog({
      kicker: 'Confirmed Transaction Receipt',
      title: tx.eventName,
      bodyHtml: `
        <div class="cert-facts-list">
          <div class="cert-fact-row"><span>Transaction Hash</span><code class="mono">${escapeHtml(shortHash(tx.txHash, 14, 10))}</code></div>
          <div class="cert-fact-row"><span>Status</span><span class="status-label is-valid">\u2713 Confirmed</span></div>
          <div class="cert-fact-row"><span>Block Number</span><strong class="mono">#${tx.blockNumber}</strong></div>
          <div class="cert-fact-row"><span>From</span><code class="mono">${escapeHtml(shortHash(tx.from, 10, 8))}</code></div>
          <div class="cert-fact-row"><span>To (Registry)</span><code class="mono">${escapeHtml(shortHash(tx.to, 10, 8))}</code></div>
          <div class="cert-fact-row"><span>Gas Used</span><strong class="mono">${escapeHtml(tx.gasUsed)}</strong></div>
        </div>
        <div>
          <strong style="display:block;font-size:13px;margin-bottom:6px">Decoded Event Arguments</strong>
          <pre class="dialog-code-block">${escapeHtml(JSON.stringify({ event: tx.eventName, args: tx.args }, null, 2))}</pre>
        </div>
      `
    });
  };

  const renderDetail = () => {
    const batch = state.batches.find((b) => b.id === selectedBatchId);
    if (!batch) {
      summaryHost.innerHTML = '<div class="empty-box"><p style="margin:0">No batches registered.</p></div>';
    } else {
      const pkgs = getBatchPackages(batch.id);
      summaryHost.innerHTML = `
        <div class="meta-line" style="margin-bottom:14px">
          <strong>${escapeHtml(batch.name)}</strong>
          <span aria-hidden="true">\u00b7</span>
          <span>${escapeHtml(formatQuantity(batch.quantity, batch.unit))}</span>
          <span aria-hidden="true">\u00b7</span>
          <span>${escapeHtml(batch.location)}</span>
          <span aria-hidden="true">\u00b7</span>
          <span>${batch.assurance === 1 ? 'Controlled Assurance' : 'Standard Assurance'}</span>
        </div>
        ${pkgs.length ? `
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Package ID</th>
                  <th>Seal</th>
                  <th style="text-align:right">Quantity</th>
                  <th>Custody</th>
                  <th>Validity</th>
                  <th>Verify</th>
                </tr>
              </thead>
              <tbody>
                ${pkgs.map((p) => {
                  const valid = isPackageValid(p);
                  return `
                    <tr>
                      <td class="mono">${escapeHtml(p.id)}</td>
                      <td class="mono"><strong>${escapeHtml(p.seal)}</strong></td>
                      <td class="num-cell">${escapeHtml(formatQuantity(p.quantity, batch.unit))}</td>
                      <td>${escapeHtml(getPackageCustodyLabel(p))}</td>
                      <td>
                        <span class="status-label ${valid ? 'is-valid' : 'is-warn'}">
                          ${valid ? '\u2713 Valid' : '! Inactive / Hold'}
                        </span>
                      </td>
                      <td><button type="button" class="btn btn-ghost btn-sm" data-verify-seal="${escapeHtml(p.seal)}">Open Seal \u2192</button></td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        ` : '<p style="margin:0;color:var(--text-secondary);font-size:14px">No packages sealed for this batch yet.</p>'}
      `;

      summaryHost.querySelectorAll('[data-verify-seal]').forEach((btn) => {
        btn.onclick = () => navigate(`verify/${encodeURIComponent(btn.dataset.verifySeal)}`);
      });
    }

    const txs = [...state.transactions]
      .filter((t) => !filterToSelected || t.batchId === selectedBatchId || t.reference === selectedBatchId)
      .sort((a, b) => b.blockNumber - a.blockNumber);

    txBody.innerHTML = txs.map((t) => `
      <tr>
        <td class="mono">#${t.blockNumber}</td>
        <td><strong>${escapeHtml(t.eventName)}</strong></td>
        <td class="mono">${escapeHtml(t.reference)}</td>
        <td>${escapeHtml(t.summary)}</td>
        <td class="mono" style="font-size:12px">${escapeHtml(formatDateTime(t.timestamp))}</td>
        <td><button type="button" class="btn btn-secondary btn-sm mono" data-tx-hash="${escapeHtml(t.txHash)}">${escapeHtml(shortHash(t.txHash, 6, 4))}</button></td>
      </tr>
    `).join('') || '<tr><td colspan="6" style="text-align:center;color:var(--text-muted);padding:24px">No matching transactions recorded.</td></tr>';

    txBody.querySelectorAll('[data-tx-hash]').forEach((btn) => {
      btn.onclick = () => openReceipt(btn.dataset.txHash);
    });
  };

  batchSelect.onchange = () => {
    selectedBatchId = batchSelect.value;
    renderDetail();
  };
  filterCheck.onchange = () => {
    filterToSelected = filterCheck.checked;
    renderDetail();
  };
  container.querySelector('#ledger-verify-batch').onclick = () => {
    if (selectedBatchId) navigate(`verify/${encodeURIComponent(selectedBatchId)}`);
  };
  container.querySelector('#ledger-open-verify').onclick = () => navigate('verify');

  const regSelect = container.querySelector('#ledger-registry-select');
  if (regSelect) {
    regSelect.onchange = async () => {
      regSelect.disabled = true;
      try {
        await selectLiveRegistry(regSelect.value);
        renderLedgerView(container, navigate, '');
      } catch (err) {
        showToast(err?.message || 'Failed to switch registry.', 'error');
        regSelect.disabled = false;
      }
    };
  }

  const refreshBtn = container.querySelector('#ledger-refresh-btn');
  if (refreshBtn) {
    refreshBtn.onclick = async () => {
      refreshBtn.disabled = true;
      try {
        await refreshLiveLedger();
        showToast('Ledger synchronized with Hardhat RPC.', 'success');
        renderLedgerView(container, navigate, selectedBatchId);
      } catch (err) {
        showToast(err?.message || 'Refresh failed.', 'error');
        refreshBtn.disabled = false;
      }
    };
  }

  renderDetail();
}
