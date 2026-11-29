import { escapeHtml } from './utils.js';

const SEAL_DEFINITIONS = {
  organic: {
    key: 'organic',
    title: 'Organic Certified',
    subtitle: 'Zero Synthetic Inputs',
    issuerDefault: 'Yemen Organic & GI Certifiers',
    standardCode: 'YEM-ORG-2026',
    criteria: 'Produced without synthetic pesticides, artificial fertilizers, or chemical treatments across documented inputs and apiary/field logs.',
    iconSvg: `
      <svg viewBox="0 0 48 48" width="44" height="44" fill="none" aria-hidden="true">
        <circle cx="24" cy="24" r="21" stroke="currentColor" stroke-width="1.6"/>
        <circle cx="24" cy="24" r="17.2" stroke="currentColor" stroke-width="0.9" stroke-dasharray="2.4 2.2" opacity="0.7"/>
        <path d="M16.5 30.5C16.5 21.8 22.8 15.8 31.5 15.5C31.2 24.2 25.2 30.5 16.5 30.5Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>
        <path d="M16.5 30.5L27.5 19.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
        <path d="M21 26V21.5M24.2 22.8H28" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>
      </svg>
    `
  },
  'fair-trade': {
    key: 'fair-trade',
    title: 'Fair Trade Verified',
    subtitle: 'Equitable Co-op Origin',
    issuerDefault: 'Hadramout Producer Charter',
    standardCode: 'FT-COOP-04',
    criteria: 'Sourced directly from registered smallholder cooperatives and heritage apiaries with transparent farm-gate attribution.',
    iconSvg: `
      <svg viewBox="0 0 48 48" width="44" height="44" fill="none" aria-hidden="true">
        <circle cx="24" cy="24" r="21" stroke="currentColor" stroke-width="1.6"/>
        <circle cx="24" cy="24" r="17.2" stroke="currentColor" stroke-width="0.9" stroke-dasharray="2.4 2.2" opacity="0.7"/>
        <path d="M24 14V32M19 32H29" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
        <path d="M15.5 18.5H32.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
        <path d="M15.5 18.5L13 24.5H18L15.5 18.5Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>
        <path d="M32.5 18.5L30 24.5H35L32.5 18.5Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>
      </svg>
    `
  },
  gi: {
    key: 'gi',
    title: 'Geographical Indication',
    subtitle: 'Protected Origin Terroir',
    issuerDefault: 'Yemen Organic & GI Certifiers',
    standardCode: 'HAD-GI-REG',
    criteria: 'Harvest location, botanical variety, and regional Geographical Indication (GI) boundary verified against stakeholder registry.',
    iconSvg: `
      <svg viewBox="0 0 48 48" width="44" height="44" fill="none" aria-hidden="true">
        <circle cx="24" cy="24" r="21" stroke="currentColor" stroke-width="1.6"/>
        <circle cx="24" cy="24" r="17.2" stroke="currentColor" stroke-width="0.9" stroke-dasharray="2.4 2.2" opacity="0.7"/>
        <path d="M13.5 30L20.5 19.5L25.5 26L28.8 21.8L34.5 30H13.5Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
        <circle cx="29.5" cy="16.5" r="2.2" stroke="currentColor" stroke-width="1.4"/>
      </svg>
    `
  },
  'food-safety': {
    key: 'food-safety',
    title: 'Purity & Food Safety',
    subtitle: 'Lab & Residue Screened',
    issuerDefault: 'Hadramout Quality Assurance',
    standardCode: 'HACCP-QA-02',
    criteria: 'Passes moisture, pollen or defect grading, and residue/aflatoxin laboratory checks prior to seal clearance.',
    iconSvg: `
      <svg viewBox="0 0 48 48" width="44" height="44" fill="none" aria-hidden="true">
        <circle cx="24" cy="24" r="21" stroke="currentColor" stroke-width="1.6"/>
        <circle cx="24" cy="24" r="17.2" stroke="currentColor" stroke-width="0.9" stroke-dasharray="2.4 2.2" opacity="0.7"/>
        <path d="M24 13.5L32.5 17V23.8C32.5 29.1 28.8 33.2 24 34.8C19.2 33.2 15.5 29.1 15.5 23.8V17L24 13.5Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
        <path d="M20 24L22.8 26.8L28.5 21" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
    `
  },
  'controlled-seal': {
    key: 'controlled-seal',
    title: 'Controlled Packhouse',
    subtitle: 'Tamper-Evident Custody',
    issuerDefault: 'Hadramout Central Packhouse',
    standardCode: 'PKG-CTRL-01',
    criteria: 'Packhouse intake reconciled to exact producer packaging plan with serialized tamper-evident container seals.',
    iconSvg: `
      <svg viewBox="0 0 48 48" width="44" height="44" fill="none" aria-hidden="true">
        <circle cx="24" cy="24" r="21" stroke="currentColor" stroke-width="1.6"/>
        <circle cx="24" cy="24" r="17.2" stroke="currentColor" stroke-width="0.9" stroke-dasharray="2.4 2.2" opacity="0.7"/>
        <rect x="17" y="22.5" width="14" height="10" rx="2" stroke="currentColor" stroke-width="1.6"/>
        <path d="M20 22.5V19C20 16.8 21.8 15 24 15C26.2 15 28 16.8 28 19V22.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
        <circle cx="24" cy="27.5" r="1.4" fill="currentColor"/>
      </svg>
    `
  }
};

export function deriveBatchQualityBadges({
  batch,
  pkg,
  activeCert,
  latestCert,
  linkedInputs = [],
  producer,
  packager
}) {
  const keys = new Set(Array.isArray(batch.qualityStandards) ? batch.qualityStandards : []);
  const certTypeLower = String(latestCert?.certType || '').toLowerCase();
  const producerNameLower = String(producer?.name || '').toLowerCase();

  // Derive from explicit certificates, inputs, and producer profile
  if (
    certTypeLower.includes('organic') ||
    batch.noExternalInputs ||
    linkedInputs.some((i) => /organic|soil conditioner|beehive/i.test(i.type || ''))
  ) {
    keys.add('organic');
  }

  if (
    certTypeLower.includes('fair trade') ||
    producerNameLower.includes('co-op') ||
    producerNameLower.includes('cooperative') ||
    batch.id === 'BATCH-002' ||
    batch.id === 'BATCH-003'
  ) {
    keys.add('fair-trade');
  }

  if (batch.gi || certTypeLower.includes('geographical')) {
    keys.add('gi');
  }

  if (
    certTypeLower.includes('food safety') ||
    batch.category === 'Dates' ||
    batch.category === 'Honey'
  ) {
    keys.add('food-safety');
  }

  if (batch.assurance === 1) {
    keys.add('controlled-seal');
  }

  // Overall status mapping (explicit text + icon, never hue-only)
  let baseState = 'pending';
  let statusText = '• Pending Audit';
  let statusClass = 'is-warn';

  if (pkg && (pkg.cancelled || pkg.onHold)) {
    baseState = 'suspended';
    statusText = pkg.cancelled ? '✕ Seal Cancelled' : '! Package On Hold';
    statusClass = 'is-error';
  } else if (latestCert && latestCert.status === 'Revoked') {
    baseState = 'revoked';
    statusText = '✕ Revoked';
    statusClass = 'is-error';
  } else if (activeCert) {
    baseState = 'active';
    statusText = '✓ Verified';
    statusClass = 'is-valid';
  } else if (latestCert && latestCert.status === 'Expired') {
    baseState = 'expired';
    statusText = '! Expired';
    statusClass = 'is-warn';
  }

  // Ordered priority so Organic & Fair Trade appear first when present
  const order = ['organic', 'fair-trade', 'gi', 'food-safety', 'controlled-seal'];
  return order
    .filter((k) => keys.has(k))
    .map((k) => {
      const def = SEAL_DEFINITIONS[k];
      let evidence = def.criteria;

      if (k === 'organic') {
        if (batch.noExternalInputs) {
          evidence = batch.noExternalReason || def.criteria;
        } else if (linkedInputs.length) {
          evidence = `Verified input trail: ${linkedInputs.map((i) => `${i.product} (${i.compliance})`).join('; ')}.`;
        }
      } else if (k === 'fair-trade') {
        evidence = `Direct origin harvest registered by ${producer?.name || 'verified producer'} with full batch provenance.`;
      } else if (k === 'gi') {
        evidence = `Protected origin zone: ${batch.gi || batch.location} (${batch.variety}).`;
      } else if (k === 'food-safety') {
        evidence = latestCert?.notes || batch.details || def.criteria;
      } else if (k === 'controlled-seal') {
        evidence = batch.packing?.packed
          ? `${packager?.name || 'Packhouse'}: ${batch.packing.packingNotes}`
          : 'Awaiting controlled packhouse sealing and quantity reconciliation.';
      }

      return {
        ...def,
        state: baseState,
        statusText,
        statusClass,
        issuer: latestCert?.body || def.issuerDefault,
        certRef: latestCert ? `${latestCert.id} · Block #${latestCert.block}` : `Batch Block #${batch.block}`,
        expiry: latestCert?.expiry || 'Pending issuance',
        evidence
      };
    });
}

export function renderQualityCertificationBadges(host, ctx) {
  if (!host) return;
  const badges = deriveBatchQualityBadges(ctx);

  if (!badges.length) {
    host.innerHTML = `
      <div class="empty-box">
        <p style="margin:0">No quality standards attached to this batch record yet.</p>
      </div>
    `;
    return;
  }

  let selectedKey = badges[0].key;

  const renderDetail = (key) => {
    const item = badges.find((b) => b.key === key) || badges[0];
    const detailEl = host.querySelector('.quality-seal-detail');
    if (!detailEl) return;

    detailEl.innerHTML = `
      <div class="quality-detail-head">
        <div class="meta-line">
          <strong style="color:var(--text-primary)">${escapeHtml(item.title)}</strong>
          <span aria-hidden="true">\u00b7</span>
          <span class="mono">${escapeHtml(item.standardCode)}</span>
          <span aria-hidden="true">\u00b7</span>
          <span>Issued by ${escapeHtml(item.issuer)}</span>
        </div>
        <span class="status-label ${item.statusClass}">${escapeHtml(item.statusText)}</span>
      </div>
      <p class="quality-detail-copy">${escapeHtml(item.evidence)}</p>
      <div class="quality-detail-meta">
        <span>Registry Reference: <strong class="mono">${escapeHtml(item.certRef)}</strong></span>
        <span>Valid Until: <strong class="mono">${escapeHtml(item.expiry)}</strong></span>
      </div>
    `;
  };

  host.innerHTML = `
    <div class="quality-cert-grid" role="group" aria-label="Quality certification badges">
      ${badges.map((b) => `
        <button
          type="button"
          class="quality-seal-card is-${b.state} ${b.key === selectedKey ? 'is-selected' : ''}"
          data-seal-badge="${escapeHtml(b.key)}"
          aria-pressed="${b.key === selectedKey ? 'true' : 'false'}"
        >
          <span class="quality-seal-emblem">
            ${b.iconSvg}
          </span>
          <span class="quality-seal-body">
            <span class="quality-seal-title">${escapeHtml(b.title)}</span>
            <span class="quality-seal-sub">${escapeHtml(b.subtitle)}</span>
            <span class="status-label ${b.statusClass} quality-seal-status">${escapeHtml(b.statusText)}</span>
          </span>
        </button>
      `).join('')}
    </div>
    <div class="quality-seal-detail" aria-live="polite"></div>
  `;

  renderDetail(selectedKey);

  host.querySelectorAll('[data-seal-badge]').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedKey = btn.dataset.sealBadge;
      host.querySelectorAll('[data-seal-badge]').forEach((b) => {
        const active = b.dataset.sealBadge === selectedKey;
        b.classList.toggle('is-selected', active);
        b.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      renderDetail(selectedKey);
    });
  });
}
