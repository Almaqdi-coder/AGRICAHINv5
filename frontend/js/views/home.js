import { ASSETS, PRODUCE_PROFILES } from '../assets.js';
import {
  ROLE_META,
  connectLiveWallet,
  getConnectionInfo,
  getSessionIdentity,
  signOutPreviewRole,
  switchLiveWallet
} from '../ledger.js';
import { escapeHtml, openDialog, shortHash, showToast } from '../utils.js';

const JOURNEY_ROUTES = {
  controlled: [
    {
      num: '01',
      role: 'Input Supplier',
      short: 'Logs agricultural inputs',
      detail: 'Registers fertilisers, organic treatments, or apiary equipment with compliance evidence and assigns them to a producer wallet.'
    },
    {
      num: '02',
      role: 'Producer',
      short: 'Registers harvest & plan',
      detail: 'Records coffee, honey, or dates with linked inputs (or an explanation if none), selects Controlled assurance, and defines the packaging plan.'
    },
    {
      num: '03',
      role: 'Certifier',
      short: 'Preliminary inspection',
      detail: 'Reviews harvest records, input compliance, and origin evidence before approving the batch for packhouse receipt.'
    },
    {
      num: '04',
      role: 'Packager',
      short: 'Receives & seals packages',
      detail: 'Confirms physical weight at the packhouse, seals individual packages matching the producer plan, and attaches unique alphanumeric seals.'
    },
    {
      num: '05',
      role: 'Certifier',
      short: 'Issues final certificate',
      detail: 'Verifies sealed quantities against the producer plan and issues the digital certificate required before packhouse release.'
    },
    {
      num: '06',
      role: 'Transporter',
      short: 'Verifies seals & climate',
      detail: 'Inspects physical seals at pickup, logs temperature and humidity observations across checkpoints, and records delivery.'
    },
    {
      num: '07',
      role: 'Retailer & Consumer',
      short: 'Receives & verifies',
      detail: 'Retailer checks the delivered seal and prints QR labels; consumers inspect the complete provenance and certificate by seal number.'
    }
  ],
  standard: [
    {
      num: '01',
      role: 'Input Supplier',
      short: 'Logs agricultural inputs',
      detail: 'Records compliant agricultural inputs or hive equipment supplied to the producer prior to harvest.'
    },
    {
      num: '02',
      role: 'Producer',
      short: 'Registers harvest & plan',
      detail: 'Logs product details, quantity, and packaging plan under Standard (producer-packed) assurance.'
    },
    {
      num: '03',
      role: 'Certifier',
      short: 'Inspects & certifies batch',
      detail: 'Reviews production evidence and issues an active digital certificate so the producer is authorized to seal packages.'
    },
    {
      num: '04',
      role: 'Producer',
      short: 'Seals & assigns packages',
      detail: 'Packages the certified batch according to the plan, applies seals, and assigns independent transporter and retailer accounts.'
    },
    {
      num: '05',
      role: 'Transporter',
      short: 'Collects & logs transit',
      detail: 'Confirms physical seal and quantity on collection, records transit conditions, and delivers to the retail destination.'
    },
    {
      num: '06',
      role: 'Retailer',
      short: 'Confirms retail receipt',
      detail: 'Verifies the intact physical seal on arrival and prepares consumer QR verification labels.'
    },
    {
      num: '07',
      role: 'Consumer',
      short: 'Verifies package seal',
      detail: 'Enters the seal or scans the QR code to inspect origin, active certificate status, and delivery checkpoints.'
    }
  ]
};

const WORKSPACE_DIRECTORY = [
  { route: 'workspace/supplier', code: '01', title: 'Input Supplier', desc: 'Record compliant fertilisers, bio-treatments, and apiary equipment.' },
  { route: 'workspace/farmer', code: '02', title: 'Producer', desc: 'Register harvests, build packaging plans, seal standard lots, and assign dispatch.' },
  { route: 'workspace/certifier', code: '03', title: 'Certifier', desc: 'Review compliance, issue digital certificates, and resolve package holds.' },
  { route: 'workspace/packager', code: '04', title: 'Packager', desc: 'Receive approved controlled batches, apply serialized seals, and release goods.' },
  { route: 'workspace/transporter', code: '05', title: 'Transporter', desc: 'Verify physical seals at pickup, log temperature checkpoints, and confirm delivery.' },
  { route: 'workspace/retailer', code: '06', title: 'Retailer', desc: 'Confirm package receipt and download high-contrast SVG seal QR labels.' },
  { route: 'verify', code: '07', title: 'Consumer Verification', desc: 'Look up any seal or batch ID to inspect provenance and certification.' },
  { route: 'workspace/admin', code: '08', title: 'Administrator', desc: 'Register supply-chain participants and manage active role permissions.' }
];

export function openQrScannerModal(onDecoded) {
  let activeStream = null;
  let rafTimer = null;

  const stopCamera = () => {
    if (rafTimer) cancelAnimationFrame(rafTimer);
    if (activeStream) {
      activeStream.getTracks().forEach((t) => t.stop());
      activeStream = null;
    }
  };

  openDialog({
    kicker: 'QR Seal Lookup',
    title: 'Scan a Package Seal',
    bodyHtml: `
      <p style="margin:0;color:var(--text-secondary)">
        Use your device camera or select a quick sample seal to open its package verification record.
      </p>
      <div id="qr-camera-area" style="display:none">
        <video id="qr-video" playsinline muted style="width:100%;border-radius:10px;border:1px solid var(--border-hairline);background:#111"></video>
      </div>
      <p id="qr-scan-status" class="field-hint" style="margin:0"></p>
      <div class="form-actions" style="margin-top:4px">
        <button type="button" class="btn btn-primary" id="qr-start-camera">Start Camera Scanner</button>
        <button type="button" class="btn btn-secondary" data-sample-seal="HAD-HONEY-001">Try HAD-HONEY-001</button>
        <button type="button" class="btn btn-secondary" data-sample-seal="HAD-COFFEE-001">Try HAD-COFFEE-001</button>
      </div>
    `,
    onMount(dialog) {
      const statusEl = dialog.querySelector('#qr-scan-status');
      const startBtn = dialog.querySelector('#qr-start-camera');
      const camArea = dialog.querySelector('#qr-camera-area');
      const video = dialog.querySelector('#qr-video');

      dialog.addEventListener('close', stopCamera, { once: true });

      dialog.querySelectorAll('[data-sample-seal]').forEach((btn) => {
        btn.onclick = () => {
          stopCamera();
          dialog.close();
          onDecoded(btn.dataset.sampleSeal);
        };
      });

      startBtn.onclick = async () => {
        if (!('BarcodeDetector' in window) || !navigator.mediaDevices?.getUserMedia) {
          statusEl.textContent = 'Camera QR detection is unavailable in this browser. Enter the seal number manually or pick a sample seal above.';
          return;
        }
        try {
          statusEl.textContent = 'Requesting camera access...';
          activeStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
          video.srcObject = activeStream;
          await video.play();
          camArea.style.display = 'block';
          statusEl.textContent = 'Point the camera at an AgriChain package QR label.';
          const detector = new window.BarcodeDetector({ formats: ['qr_code'] });

          const scanFrame = async () => {
            if (!activeStream) return;
            try {
              const codes = await detector.detect(video);
              if (codes.length && codes[0].rawValue) {
                const raw = codes[0].rawValue;
                const hashMatch = raw.match(/#seal\/([^/?#]+)/i);
                const extracted = hashMatch ? decodeURIComponent(hashMatch[1]) : raw.trim();
                stopCamera();
                dialog.close();
                onDecoded(extracted);
                return;
              }
            } catch {
              // Continue scanning
            }
            rafTimer = requestAnimationFrame(scanFrame);
          };
          rafTimer = requestAnimationFrame(scanFrame);
        } catch {
          statusEl.textContent = 'Camera permission was declined or no camera was found. Use manual seal lookup instead.';
        }
      };
    }
  });
}

export function renderHomeView(container, navigate) {
  let activeRoute = 'controlled';
  let activeStepIndex = 0;
  const conn = getConnectionInfo();
  const identity = getSessionIdentity();
  const heldRoleLabels = identity.roles.map((r) => ROLE_META[r]?.label || r).join(', ');

  container.innerHTML = `
    <section class="hero-section">
      <div class="container">
        <div class="hero-grid">
          <div class="hero-copy">
            <span class="kicker">Hadramout, Yemen · Agricultural Traceability</span>
            <h1>Clear origins.<br>Verified seals.<br><em>Trust you can trace.</em></h1>
            <p class="hero-lead">
              Follow Sidr honey, highland Arabica coffee, and oasis dates from registered inputs and harvest lots through digital certification, serialized sealing, and retail delivery.
            </p>
            <form class="seal-lookup-box" id="home-seal-form">
              <label class="seal-lookup-label" for="home-seal-input">Verify a package seal or batch ID</label>
              <div class="seal-input-row">
                <input id="home-seal-input" placeholder="e.g. HAD-HONEY-001 or BATCH-001" autocomplete="off" required />
                <button type="submit" class="btn btn-primary">Verify Product</button>
              </div>
              <div class="seal-quick-links">
                <div class="sample-links">
                  <span>Sample seals:</span>
                  <button type="button" class="text-link-btn" data-try-seal="HAD-HONEY-001">HAD-HONEY-001</button>
                  <button type="button" class="text-link-btn" data-try-seal="HAD-COFFEE-001">HAD-COFFEE-001</button>
                  <button type="button" class="text-link-btn" data-try-seal="HAD-DATES-001">HAD-DATES-001</button>
                </div>
                <button type="button" class="text-link-btn" id="home-qr-btn">Scan QR label</button>
              </div>
            </form>
          </div>

          <div class="hero-media">
            <img src="${ASSETS.heroHarvest}" alt="Roasted Yemeni coffee beans, golden Sidr honey jar with honeycomb, and Khlas dates on a limestone table overlooking Hadramout valley" referrerpolicy="no-referrer" />
            <div class="hero-media-scrim">
              <span class="hero-media-meta">Hadramout Valley · Illustrative Harvest Composition</span>
              <h2>Every harvest carries a verifiable chain of custody.</h2>
              <span class="hero-media-meta">Producer · Certificate · Sealed Package · Delivery</span>
            </div>
          </div>
        </div>

        <div class="proof-strip" aria-label="Verification pillars">
          <div class="proof-item">
            <span class="proof-index">01 · Origin &amp; Inputs</span>
            <h3>Know the producer</h3>
            <p>Inspect linked agricultural inputs, harvest date, variety, and Geographical Indication zone.</p>
          </div>
          <div class="proof-item">
            <span class="proof-index">02 · Independent Review</span>
            <h3>Check the certificate</h3>
            <p>Confirm active certification status, issuing authority, expiry date, and IPFS evidence.</p>
          </div>
          <div class="proof-item">
            <span class="proof-index">03 · Tamper-Evident Seals</span>
            <h3>Follow each package</h3>
            <p>Trace individual sealed containers with recorded temperature checkpoints through retail receipt.</p>
          </div>
        </div>
      </div>
    </section>

    <section class="section-block" id="produce">
      <div class="container">
        <div class="section-header-split">
          <div>
            <span class="kicker">Signature Produce</span>
            <h2>Three heritage harvests, documented lot by lot.</h2>
          </div>
          <p>
            Illustrative regional profiles from Wadi Do\u2019an, Haraz terraces, and Seiyun palm oases. Batch-specific photos uploaded by producers are labelled separately inside verification records.
          </p>
        </div>

        <div class="produce-grid">
          ${PRODUCE_PROFILES.map((item) => `
            <article class="produce-card">
              <div class="produce-media">
                <img src="${item.image}" alt="${escapeHtml(item.alt)}" loading="lazy" referrerpolicy="no-referrer" />
              </div>
              <div class="produce-body">
                <div class="meta-line">
                  <span>${escapeHtml(item.id)}</span>
                  <span aria-hidden="true">\u00b7</span>
                  <span>${escapeHtml(item.region)}</span>
                </div>
                <h3>${escapeHtml(item.title)}</h3>
                <p>${escapeHtml(item.summary)}</p>
                <dl class="produce-specs">
                  <div>
                    <dt>Harvest Window</dt>
                    <dd>${escapeHtml(item.harvestWindow)}</dd>
                  </div>
                  <div>
                    <dt>GI Designation</dt>
                    <dd>${escapeHtml(item.giZone)}</dd>
                  </div>
                </dl>
              </div>
            </article>
          `).join('')}
        </div>

        <div class="operations-pair">
          <article class="operation-feature">
            <div class="operation-feature-media">
              <img src="${ASSETS.packagingLab}" alt="Sealed honey jars, kraft coffee pouches with tamper-evident seals, and calibrated digital scale" loading="lazy" referrerpolicy="no-referrer" />
            </div>
            <div class="operation-feature-body">
              <span class="kicker" style="margin-bottom:0">Controlled Sealing</span>
              <h3>Exact quantity reconciliation</h3>
              <p>Packhouse and producer seals must sum to the exact registered batch weight or volume before certificates finalize.</p>
            </div>
          </article>
          <article class="operation-feature">
            <div class="operation-feature-media">
              <img src="${ASSETS.coldChainDispatch}" alt="Ventilated agricultural export crates with environmental logger on loading pallet" loading="lazy" referrerpolicy="no-referrer" />
            </div>
            <div class="operation-feature-body">
              <span class="kicker" style="margin-bottom:0">Custody Checkpoints</span>
              <h3>Physical seal verification</h3>
              <p>Transporters and retailers manually enter the observed seal and measured weight at handover, flagging mismatches immediately.</p>
            </div>
          </article>
        </div>
      </div>
    </section>

    <section class="section-block" id="journey">
      <div class="container">
        <div class="section-header-split">
          <div>
            <span class="kicker">Supply-Chain Architecture</span>
            <h2>Two assurance routes, one continuous ledger.</h2>
          </div>
          <div class="segmented-group" role="group" aria-label="Assurance route">
            <button type="button" class="segmented-btn" data-route-mode="controlled" aria-pressed="true">Organisation Packed (Controlled)</button>
            <button type="button" class="segmented-btn" data-route-mode="standard" aria-pressed="false">Producer Packed (Standard)</button>
          </div>
        </div>

        <div class="journey-steps-grid" id="journey-steps-host"></div>
        <div class="journey-detail-panel" id="journey-detail-host" aria-live="polite"></div>
      </div>
    </section>

    <section class="section-block" id="workspaces">
      <div class="container">
        <div class="section-header-split">
          <div>
            <span class="kicker">Role Workspaces</span>
            <h2>Participate according to your authorized role.</h2>
          </div>
          <p>
            Workspaces enforce strict role isolation. Connect your registered MetaMask wallet in live mode—or sign in with an authorized account in preview mode—to access your scoped queue.
          </p>
        </div>

        <div class="workspace-auth-strip">
          <div class="workspace-auth-meta">
            ${conn.isLive ? (
              identity.authenticated
                ? `<strong>Wallet Connected: <code class="mono">${escapeHtml(shortHash(identity.address, 8, 6))}</code></strong><span>Authorized roles: ${escapeHtml(heldRoleLabels || 'None (Unregistered or Deactivated)')}</span>`
                : `<strong>Live Chain ${conn.chainId} (${escapeHtml(shortHash(conn.address, 6, 4))})</strong><span>Connect your MetaMask wallet to unlock your assigned workspace.</span>`
            ) : (
              identity.authenticated
                ? `<strong>Preview Session: ${escapeHtml(identity.stakeholder?.name || shortHash(identity.address, 8, 6))}</strong><span>Authorized role: ${escapeHtml(heldRoleLabels || 'Inactive')}</span>`
                : '<strong>Preview Ledger · No Active Session</strong><span>Select any role below to sign in with an authorized account.</span>'
            )}
          </div>
          <div class="workspace-auth-actions">
            ${conn.isLive
              ? `<button type="button" class="btn btn-secondary btn-sm" id="home-wallet-btn">${identity.authenticated ? 'Switch Account' : 'Connect MetaMask'}</button>`
              : (identity.authenticated ? '<button type="button" class="btn btn-secondary btn-sm" id="home-signout-btn">Sign Out</button>' : '')}
          </div>
        </div>

        <div class="role-grid">
          ${WORKSPACE_DIRECTORY.map((w) => {
            const isPublic = w.route === 'verify';
            const roleKey = w.route.startsWith('workspace/') ? w.route.slice('workspace/'.length) : '';
            const hasAccess = isPublic || (identity.authenticated && identity.roles.includes(roleKey));
            const statusText = isPublic
              ? 'Public Access \u2192'
              : hasAccess
                ? 'Authorized \u2192'
                : (conn.isLive ? 'Locked \u00b7 Role Required' : 'Locked \u00b7 Sign In');
            return `
              <button type="button" class="role-card ${hasAccess ? '' : 'is-locked'}" data-open-route="${w.route}">
                <div class="role-card-head">
                  <span class="role-card-code">${w.code}</span>
                  <span class="${hasAccess ? 'role-access-tag' : 'role-lock-tag'}">${escapeHtml(statusText)}</span>
                </div>
                <h3>${escapeHtml(w.title)}</h3>
                <p>${escapeHtml(w.desc)}</p>
              </button>
            `;
          }).join('')}
        </div>
      </div>
    </section>
  `;

  const renderJourney = () => {
    const steps = JOURNEY_ROUTES[activeRoute];
    const stepsHost = container.querySelector('#journey-steps-host');
    const detailHost = container.querySelector('#journey-detail-host');
    stepsHost.innerHTML = steps.map((s, idx) => `
      <button type="button" class="journey-step-btn" data-step-idx="${idx}" aria-pressed="${idx === activeStepIndex}">
        <span class="journey-step-num">${s.num}</span>
        <strong>${escapeHtml(s.role)}</strong>
        <small>${escapeHtml(s.short)}</small>
      </button>
    `).join('');

    const current = steps[activeStepIndex] || steps[0];
    detailHost.innerHTML = `
      <div>
        <strong>Step ${current.num}: ${escapeHtml(current.role)}</strong>
        <p>${escapeHtml(current.detail)}</p>
      </div>
      <button type="button" class="btn btn-secondary btn-sm" id="journey-open-ledger">Inspect Blockchain Ledger</button>
    `;

    stepsHost.querySelectorAll('[data-step-idx]').forEach((btn) => {
      btn.onclick = () => {
        activeStepIndex = Number(btn.dataset.stepIdx);
        renderJourney();
      };
    });
    detailHost.querySelector('#journey-open-ledger').onclick = () => navigate('ledger');
  };

  renderJourney();

  container.querySelectorAll('[data-route-mode]').forEach((btn) => {
    btn.onclick = () => {
      activeRoute = btn.dataset.routeMode;
      activeStepIndex = 0;
      container.querySelectorAll('[data-route-mode]').forEach((b) => {
        b.setAttribute('aria-pressed', String(b === btn));
      });
      renderJourney();
    };
  });

  const sealForm = container.querySelector('#home-seal-form');
  const sealInput = container.querySelector('#home-seal-input');
  sealForm.onsubmit = (e) => {
    e.preventDefault();
    const val = sealInput.value.trim();
    if (!val) {
      showToast('Enter a seal number or batch ID.');
      return;
    }
    navigate(`verify/${encodeURIComponent(val.toUpperCase())}`);
  };

  container.querySelectorAll('[data-try-seal]').forEach((btn) => {
    btn.onclick = () => navigate(`verify/${encodeURIComponent(btn.dataset.trySeal)}`);
  });

  container.querySelector('#home-qr-btn').onclick = () => {
    openQrScannerModal((seal) => navigate(`verify/${encodeURIComponent(seal.toUpperCase())}`));
  };

  container.querySelectorAll('[data-open-route]').forEach((btn) => {
    btn.onclick = () => navigate(btn.dataset.openRoute);
  });

  const walletBtn = container.querySelector('#home-wallet-btn');
  if (walletBtn) {
    walletBtn.onclick = async () => {
      try {
        const res = identity.authenticated ? await switchLiveWallet() : await connectLiveWallet();
        showToast(`Connected ${shortHash(res.address, 6, 4)}${res.roles.length ? ` (${res.roles.join(', ')})` : ''}`);
        renderHomeView(container, navigate);
      } catch (err) {
        showToast(err.message);
      }
    };
  }

  const signOutBtn = container.querySelector('#home-signout-btn');
  if (signOutBtn) {
    signOutBtn.onclick = () => {
      signOutPreviewRole();
      showToast('Signed out of workspace session.');
      renderHomeView(container, navigate);
    };
  }

  return () => {};
}
