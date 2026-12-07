import { getConnectionInfo, initLedgerConnection, refreshLiveLedger } from './ledger.js';
import { renderConsumerView } from './views/consumer.js';
import { renderHomeView } from './views/home.js';
import { renderLedgerView } from './views/ledger.js';
import { renderWorkspaceView } from './views/workspaces.js';

const viewport = document.getElementById('main-viewport');
let activeCleanup = null;
let isSyncingResponsiveGrid = false;

export function applyResponsiveGridSystem(root = viewport, routeView = '') {
  if (!root || isSyncingResponsiveGrid) return;
  isSyncingResponsiveGrid = true;
  try {
    if (!root.classList.contains('app-main-grid')) {
      root.classList.add('app-main-grid');
    }
    if (routeView) {
      root.dataset.routeView = routeView;
    }

    const wsHost = root.querySelector('#ws-content-host');
    if (wsHost) {
      if (!wsHost.classList.contains('ws-dashboard-grid')) {
        wsHost.classList.add('ws-dashboard-grid');
      }
      wsHost.style.removeProperty('display');
      wsHost.style.removeProperty('flex-direction');
      wsHost.style.removeProperty('gap');
    }

    if ((routeView || root.dataset.routeView) === 'ledger') {
      const ledgerSection = root.querySelector('section.container');
      if (ledgerSection && !ledgerSection.classList.contains('ledger-dashboard-grid')) {
        ledgerSection.classList.add('ledger-dashboard-grid');
      }
    }

    root.querySelectorAll('.table-wrap > table').forEach((table) => {
      const wrap = table.parentElement;
      if (wrap && !wrap.classList.contains('is-responsive-card-table')) {
        wrap.classList.add('is-responsive-card-table');
      }
      if (!table.classList.contains('responsive-stack-table')) {
        table.classList.add('responsive-stack-table');
      }

      const headers = Array.from(table.querySelectorAll('thead th')).map((th) =>
        String(th.textContent || '').replace(/\s+/g, ' ').trim()
      );
      if (!headers.length) return;

      table.querySelectorAll('tbody tr').forEach((row) => {
        const cells = Array.from(row.children).filter((el) => el.tagName === 'TD');
        cells.forEach((cell, idx) => {
          if (cell.hasAttribute('colspan') && Number(cell.getAttribute('colspan')) > 1) {
            if (!cell.classList.contains('is-empty-cell')) {
              cell.classList.add('is-empty-cell');
            }
            if (cell.hasAttribute('data-label')) {
              cell.removeAttribute('data-label');
            }
          } else {
            const label = headers[idx] || '';
            if (cell.dataset.label !== label) {
              cell.dataset.label = label;
            }
            if (cell.classList.contains('is-empty-cell')) {
              cell.classList.remove('is-empty-cell');
            }
          }
        });
      });
    });
  } finally {
    isSyncingResponsiveGrid = false;
  }
}

function parseRoute() {
  const raw = window.location.hash.replace(/^#/, '');
  if (!raw || raw === 'home' || raw === 'produce' || raw === 'journey' || raw === 'workspaces') {
    return { view: 'home', anchor: raw && raw !== 'home' ? raw : '' };
  }
  const parts = raw.split('/').map((p) => {
    try {
      return decodeURIComponent(p);
    } catch {
      return p;
    }
  });
  if (parts[0] === 'verify' || parts[0] === 'seal') {
    return { view: 'verify', param: parts[1] || '' };
  }
  if (parts[0] === 'ledger' || parts[0] === 'review') {
    return { view: 'ledger', param: parts[1] || '' };
  }
  if (parts[0] === 'workspace') {
    return { view: 'workspace', param: parts[1] || 'farmer' };
  }
  return { view: 'home', anchor: '' };
}

function updateNavActiveState(view, anchor) {
  document.querySelectorAll('.main-nav a').forEach((link) => {
    link.classList.remove('is-active');
    const navTarget = link.dataset.nav || link.dataset.navAnchor;
    if (view === 'ledger' && navTarget === 'ledger') link.classList.add('is-active');
    if (view === 'home' && anchor && navTarget === anchor) link.classList.add('is-active');
  });
}

export function navigate(routePath) {
  const nextHash = '#' + String(routePath || 'home').replace(/^#/, '');
  if (window.location.hash === nextHash) {
    renderRoute();
  } else {
    window.location.hash = nextHash;
  }
}

function renderRoute(options = {}) {
  if (typeof activeCleanup === 'function') {
    activeCleanup();
    activeCleanup = null;
  }

  const route = parseRoute();
  updateNavActiveState(route.view, route.anchor);

  try {
    if (route.view === 'verify') {
      activeCleanup = renderConsumerView(viewport, navigate, route.param);
      window.scrollTo({ top: 0 });
    } else if (route.view === 'ledger') {
      renderLedgerView(viewport, navigate, route.param);
      window.scrollTo({ top: 0 });
    } else if (route.view === 'workspace') {
      renderWorkspaceView(viewport, navigate, route.param);
      window.scrollTo({ top: 0 });
    } else {
      activeCleanup = renderHomeView(viewport, navigate);
      if (!options.skipHomeScroll) {
        if (route.anchor) {
          setTimeout(() => {
            document.getElementById(route.anchor)?.scrollIntoView({ behavior: 'smooth' });
          }, 40);
        } else {
          window.scrollTo({ top: 0 });
        }
      }
    }
    applyResponsiveGridSystem(viewport, route.view);
  } catch (err) {
    console.error('AgriChain route render error:', err);
    if (viewport) {
      viewport.innerHTML = `
        <section class="container" style="padding:56px 24px">
          <div class="panel">
            <span class="kicker">Interface Recovery</span>
            <h2>Unable to render view</h2>
            <p>${String(err?.message || 'An unexpected error occurred while loading this page.')}</p>
            <button type="button" class="btn btn-primary" onclick="location.hash='#home';location.reload()">Return Home</button>
          </div>
        </section>
      `;
      applyResponsiveGridSystem(viewport, 'error');
    }
  }
}

let booted = false;
async function bootApp() {
  if (booted) return;
  booted = true;

  if (viewport) {
    viewport.classList.add('app-main-grid');
    if (typeof MutationObserver !== 'undefined') {
      const gridObserver = new MutationObserver(() => {
        applyResponsiveGridSystem(viewport, parseRoute().view);
      });
      gridObserver.observe(viewport, { childList: true, subtree: true });
    }
  }

  const verifyBtn = document.getElementById('header-verify-btn');
  if (verifyBtn) verifyBtn.onclick = () => navigate('verify');

  document.querySelectorAll('[data-nav]').forEach((link) => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      navigate(link.dataset.nav);
    });
  });

  document.querySelectorAll('[data-nav-anchor]').forEach((link) => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      const anchor = link.dataset.navAnchor;
      if (parseRoute().view === 'home') {
        document.getElementById(anchor)?.scrollIntoView({ behavior: 'smooth' });
      } else {
        navigate(anchor);
      }
    });
  });

  window.addEventListener('hashchange', () => renderRoute());
  renderRoute();

  const requestedContract = new URLSearchParams(window.location.search).get('contract') || '';
  await initLedgerConnection(requestedContract).catch((err) => {
    console.warn('AgriChain ledger init fallback:', err?.message || err);
  });

  // Re-render active view after live chain hydration completes
  renderRoute({ skipHomeScroll: true });

  if (typeof window !== 'undefined' && window.ethereum?.on) {
    const syncWalletEvent = async () => {
      if (getConnectionInfo().isLive) {
        await initLedgerConnection(getConnectionInfo().address).catch(() => {});
        renderRoute({ skipHomeScroll: true });
      } else {
        await refreshLiveLedger().catch(() => {});
      }
    };
    window.ethereum.on('accountsChanged', syncWalletEvent);
    window.ethereum.on('chainChanged', syncWalletEvent);
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootApp);
} else {
  bootApp();
}
