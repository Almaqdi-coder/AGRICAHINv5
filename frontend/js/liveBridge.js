import { ethers } from 'ethers';
import './packaging-plan-core.js';

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';
const ROLE_KEYS = ['ADMIN', 'SUPPLIER', 'FARMER', 'CERTIFIER', 'PACKAGER', 'TRANSPORTER', 'RETAILER'];
const ROLE_MAP = {
  ADMIN: 'admin',
  SUPPLIER: 'supplier',
  FARMER: 'farmer',
  CERTIFIER: 'certifier',
  PACKAGER: 'packager',
  TRANSPORTER: 'transporter',
  RETAILER: 'retailer'
};

const CATEGORIES = ['Coffee', 'Honey', 'Dates'];
const CERT_TYPE_LABELS = ['Organic & Single-Origin', 'Purity & Quality Assurance', 'Geographical Indication (GI)'];

const runtime = {
  ready: false,
  checking: false,
  rpcUrl: 'http://127.0.0.1:8545',
  shared: false,
  chainId: 31337,
  configs: [],
  activeConfig: null,
  provider: null,
  contract: null,
  connectedAccount: '',
  connectedRoles: [],
  storageInfo: { configured: false, provider: 'Pinata', uploadToken: '' },
  error: ''
};

const metaMemory = new Map();

function localMetaStorageKey() {
  const addr = runtime.activeConfig?.address || 'default';
  return `agrichain_meta_v5_${runtime.chainId}_${addr.toLowerCase()}`;
}

function readLocalMeta(ref) {
  try {
    const map = JSON.parse(localStorage.getItem(localMetaStorageKey()) || '{}');
    return map[ref] || {};
  } catch {
    return {};
  }
}

function writeLocalMeta(ref, data) {
  try {
    const key = localMetaStorageKey();
    const map = JSON.parse(localStorage.getItem(key) || '{}');
    map[ref] = data;
    localStorage.setItem(key, JSON.stringify(map));
  } catch {
    // Ignore localStorage quota failures
  }
}

export function fromChainQty(rawValue, unit) {
  const n = Number(rawValue);
  return Number(unit) === 2 ? n : n / 1000;
}

export function toChainQty(uiValue, unit) {
  const scale = Number(unit) === 2 ? 1 : 1000;
  const raw = Number(uiValue) * scale;
  const rounded = Math.round(raw);
  if (!Number.isSafeInteger(rounded) || Math.abs(raw - rounded) > 1e-6 || rounded <= 0) {
    throw new Error('Enter a valid positive quantity in the selected unit.');
  }
  return BigInt(rounded);
}

export function numericChainId(prefixedId, prefix) {
  const match = String(prefixedId || '').trim().toUpperCase().match(new RegExp(`^(?:${prefix}-)?([1-9][0-9]*|0+[1-9][0-9]*)$`));
  if (!match) throw new Error(`Invalid ${prefix} identifier.`);
  return BigInt(match[1]);
}

export function formatChainId(prefix, num) {
  return `${prefix}-${String(Number(num)).padStart(3, '0')}`;
}

async function fetchJsonNoStore(url) {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

export async function refreshStorageSettings() {
  try {
    const data = await fetchJsonNoStore('/api/storage');
    runtime.storageInfo = {
      configured: Boolean(data.configured),
      provider: data.provider || 'Pinata',
      uploadToken: data.uploadToken || ''
    };
  } catch {
    runtime.storageInfo = { configured: false, provider: 'Unavailable', uploadToken: '' };
  }
  return runtime.storageInfo;
}

const metaInFlight = new Map();

export async function resolveMetadata(ref) {
  if (!ref) return {};
  if (metaMemory.has(ref)) return metaMemory.get(ref);
  if (metaInFlight.has(ref)) return metaInFlight.get(ref);

  const task = (async () => {
    if (String(ref).startsWith('ipfs://')) {
      const cid = String(ref).slice(7);
      try {
        const res = await fetch(`/api/storage/metadata/${encodeURIComponent(cid)}`, {
          cache: 'no-store',
          signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(3500) : undefined
        });
        if (res.ok) {
          const payload = await res.json();
          const data = payload?.data || {};
          metaMemory.set(ref, data);
          return data;
        }
      } catch {
        // Fall through cleanly if offline, timed out, or unpinned locally
      }
    }

    if (String(ref).startsWith('local:sha256:')) {
      const data = readLocalMeta(ref);
      metaMemory.set(ref, data);
      return data;
    }

    return {};
  })();

  metaInFlight.set(ref, task);
  try {
    return await task;
  } finally {
    metaInFlight.delete(ref);
  }
}

export async function saveMetadataRef(data) {
  const clean = {};
  for (const [k, v] of Object.entries(data || {})) {
    if (v !== undefined && v !== null && v !== '') {
      clean[k] = typeof v === 'string' ? v.slice(0, 4000) : v;
    }
  }

  await refreshStorageSettings();
  if (runtime.storageInfo.configured && runtime.storageInfo.uploadToken) {
    const res = await fetch('/api/storage/metadata', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-AgriChain-Token': runtime.storageInfo.uploadToken
      },
      body: JSON.stringify(clean)
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(out.error || 'Failed to upload metadata to IPFS.');
    metaMemory.set(out.reference, clean);
    return out.reference;
  }

  const bytes = new TextEncoder().encode(JSON.stringify(clean));
  const ref = `local:sha256:${ethers.sha256(bytes).slice(2)}`;
  writeLocalMeta(ref, clean);
  metaMemory.set(ref, clean);
  return ref;
}

export async function uploadEvidenceFile(file) {
  if (!file) return null;
  await refreshStorageSettings();
  if (!runtime.storageInfo.configured || !runtime.storageInfo.uploadToken) {
    return null;
  }
  const bytes = await file.arrayBuffer();
  const res = await fetch('/api/storage/file', {
    method: 'POST',
    headers: {
      'Content-Type': file.type || 'application/octet-stream',
      'X-AgriChain-Token': runtime.storageInfo.uploadToken,
      'X-File-Name': encodeURIComponent(file.name || 'evidence')
    },
    body: bytes
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error || 'IPFS evidence file upload failed.');
  return out;
}

export async function probeChainConnection(requestedAddress = '') {
  runtime.checking = true;
  runtime.error = '';
  try {
    const active = await fetchJsonNoStore('/config/deployment.json');
    let archived = [];
    try {
      const reg = await fetchJsonNoStore('/config/registries.json');
      archived = Array.isArray(reg?.archives) ? reg.archives : [];
    } catch {
      archived = [];
    }

    const choices = [
      { ...active, readOnly: false, label: `V${active.version || 5} Active Registry` },
      ...archived.map((item) => ({ ...item, readOnly: true, label: `V${item.version || 1} Archived (Read Only)` }))
    ];
    runtime.configs = choices;

    const chosen = requestedAddress
      ? choices.find((c) => c.address.toLowerCase() === requestedAddress.toLowerCase()) || choices[0]
      : choices[0];
    runtime.activeConfig = chosen;
    runtime.chainId = Number(chosen.chainId || 31337);

    let rpcUrl = 'http://127.0.0.1:8545';
    let shared = false;
    try {
      const conn = await fetchJsonNoStore('/api/connection');
      if (conn?.rpcUrl) rpcUrl = conn.rpcUrl;
      shared = Boolean(conn?.shared);
    } catch {
      // Vite dev server without start-local.cjs still probes 127.0.0.1:8545 directly
    }
    runtime.rpcUrl = rpcUrl;
    runtime.shared = shared;

    const provider = new ethers.JsonRpcProvider(rpcUrl, undefined, { batchMaxCount: 1 });
    let timerId;
    const [network, code] = await Promise.race([
      Promise.all([provider.getNetwork(), provider.getCode(chosen.address)]),
      new Promise((_, reject) => {
        timerId = setTimeout(() => {
          provider.destroy();
          reject(new Error('RPC timeout'));
        }, 2200);
      })
    ]).finally(() => clearTimeout(timerId));

    if (Number(network.chainId) !== runtime.chainId || !code || code === '0x') {
      provider.destroy();
      throw new Error(`Contract ${chosen.address.slice(0, 10)} not deployed on chain ${runtime.chainId}.`);
    }

    runtime.provider = provider;
    runtime.contract = new ethers.Contract(chosen.address, chosen.abi, provider);
    runtime.ready = true;
    await refreshStorageSettings();

    // Sync already-authorized MetaMask account silently if connected (bounded so locked wallets never stall startup)
    if (typeof window !== 'undefined' && window.ethereum) {
      try {
        const accounts = await Promise.race([
          window.ethereum.request({ method: 'eth_accounts' }),
          new Promise((resolve) => setTimeout(() => resolve([]), 1500))
        ]);
        if (Array.isArray(accounts) && accounts[0]) {
          await syncConnectedAccountRoles(accounts[0]);
        } else {
          await syncConnectedAccountRoles('');
        }
      } catch {
        // Ignore silent MetaMask probe failure
      }
    }
    return true;
  } catch (err) {
    runtime.ready = false;
    runtime.provider = null;
    runtime.contract = null;
    runtime.error = err?.message || 'Local Hardhat node unavailable.';
    return false;
  } finally {
    runtime.checking = false;
  }
}

async function syncConnectedAccountRoles(address) {
  if (!runtime.contract || !address) {
    runtime.connectedAccount = '';
    runtime.connectedRoles = [];
    return [];
  }
  const found = [];
  for (const key of ROLE_KEYS) {
    const roleHash = key === 'ADMIN' ? ethers.ZeroHash : ethers.id(`${key}_ROLE`);
    try {
      if (await runtime.contract.hasRole(roleHash, address)) {
        found.push(ROLE_MAP[key]);
      }
    } catch {
      // Ignore individual role lookup errors
    }
  }
  runtime.connectedAccount = address;
  runtime.connectedRoles = found;
  return found;
}

async function ensureLiveChainSelected() {
  const hexChainId = '0x' + Number(runtime.chainId || 31337).toString(16);
  const currentChain = await window.ethereum.request({ method: 'eth_chainId' }).catch(() => '');
  if (currentChain && currentChain.toLowerCase() === hexChainId.toLowerCase()) return;
  try {
    await window.ethereum.request({
      method: 'wallet_switchEthereumChain',
      params: [{ chainId: hexChainId }]
    });
  } catch (switchErr) {
    if (switchErr?.code === 4902) {
      await window.ethereum.request({
        method: 'wallet_addEthereumChain',
        params: [{
          chainId: hexChainId,
          chainName: 'AgriChain Local',
          rpcUrls: [runtime.rpcUrl || 'http://127.0.0.1:8545'],
          nativeCurrency: { name: 'ETH', symbol: 'ETH', decimals: 18 }
        }]
      });
    } else {
      throw new Error(`Switch MetaMask to Chain ID ${runtime.chainId} (${runtime.rpcUrl}).`);
    }
  }
}

function collectErrorCandidates(err, depth = 0, seen = new Set(), out = { messages: [], hexData: [] }) {
  if (!err || depth > 6) return out;
  if (typeof err === 'string') {
    if (/^0x[0-9a-fA-F]{8,}$/.test(err)) out.hexData.push(err);
    else if (err.trim()) out.messages.push(err.trim());
    return out;
  }
  if (typeof err !== 'object' || seen.has(err)) return out;
  seen.add(err);

  for (const key of ['data', 'raw', 'revertData']) {
    const val = err[key];
    if (typeof val === 'string' && /^0x[0-9a-fA-F]{8,}$/.test(val)) {
      out.hexData.push(val);
    } else if (val && typeof val === 'object') {
      collectErrorCandidates(val, depth + 1, seen, out);
    }
  }
  for (const key of ['reason', 'shortMessage', 'message']) {
    if (typeof err[key] === 'string' && err[key].trim()) {
      out.messages.push(err[key].trim());
    }
  }
  for (const key of ['error', 'info', 'originalError', 'cause']) {
    if (err[key]) collectErrorCandidates(err[key], depth + 1, seen, out);
  }
  return out;
}

export function extractReadableContractError(err) {
  if (!err) return new Error('Transaction failed.');
  if (
    typeof err?.message === 'string' &&
    /^(MetaMask wallet nonce mismatch|Contract rejected transaction:|Transaction signature cancelled)/i.test(err.message)
  ) {
    return err instanceof Error ? err : new Error(err.message);
  }
  if (err?.code === 4001 || err?.info?.error?.code === 4001 || err?.code === 'ACTION_REJECTED') {
    return new Error('Transaction signature cancelled in MetaMask.');
  }

  const { messages, hexData } = collectErrorCandidates(err);

  if (runtime.contract?.interface) {
    for (const hex of hexData) {
      try {
        const parsed = runtime.contract.interface.parseError(hex);
        if (parsed?.name) {
          return new Error(`Contract rejected transaction: ${parsed.name}`);
        }
      } catch {
        // Ignore unparsed hex payloads
      }
    }
  }

  const nonceMsg = messages.find((m) => /nonce/i.test(m) && !/coalesce/i.test(m));
  if (nonceMsg) {
    return new Error(
      `MetaMask wallet nonce mismatch (${nonceMsg}). In MetaMask open Settings → Developer tools (or Advanced) → Delete activity and nonce data, then retry.`
    );
  }

  const revertNameMatch = messages
    .map((m) => m.match(/custom error ['"]?([A-Za-z0-9_]+)/))
    .find(Boolean);
  if (revertNameMatch?.[1]) {
    return new Error(`Contract rejected transaction: ${revertNameMatch[1]}`);
  }

  const detailed = messages.find(
    (m) =>
      !/could not coalesce error/i.test(m) &&
      !/internal json-rpc error/i.test(m) &&
      !/missing revert data/i.test(m)
  );
  if (detailed) {
    return new Error(detailed.length > 260 ? detailed.slice(0, 260) + '…' : detailed);
  }

  const fallback = err?.shortMessage || err?.message || 'Transaction failed.';
  if (/could not coalesce error/i.test(fallback)) {
    return new Error(
      'MetaMask RPC transaction failed. Ensure your selected MetaMask account holds the required role, reset MetaMask nonce if stale (Settings → Developer tools → Delete activity and nonce data), and verify the local blockchain node is running.'
    );
  }
  return new Error(fallback);
}

export async function connectLiveMetaMask() {
  if (typeof window === 'undefined' || !window.ethereum) {
    throw new Error('MetaMask browser extension not detected.');
  }
  const browserProvider = new ethers.BrowserProvider(window.ethereum);
  await browserProvider.send('eth_requestAccounts', []);
  await ensureLiveChainSelected();
  const signer = await browserProvider.getSigner();
  const address = await signer.getAddress();
  await syncConnectedAccountRoles(address);
  return { address, roles: runtime.connectedRoles };
}

export async function switchLiveMetaMaskAccount() {
  if (typeof window === 'undefined' || !window.ethereum) {
    throw new Error('MetaMask browser extension not detected.');
  }
  try {
    await window.ethereum.request({
      method: 'wallet_requestPermissions',
      params: [{ eth_accounts: {} }]
    });
  } catch (err) {
    if (err?.code === 4001) {
      throw new Error('Account switch cancelled in MetaMask.');
    }
    await window.ethereum.request({ method: 'eth_requestAccounts' });
  }
  await ensureLiveChainSelected();
  const browserProvider = new ethers.BrowserProvider(window.ethereum);
  const signer = await browserProvider.getSigner();
  const address = await signer.getAddress();
  await syncConnectedAccountRoles(address);
  return { address, roles: runtime.connectedRoles };
}

async function authorizeSharedIfNeeded(signer, address) {
  if (!runtime.shared) return;
  const sessionRes = await fetch('/api/share/session', { cache: 'no-store' });
  if (sessionRes.ok) {
    const sess = await sessionRes.json();
    if (sess?.wallet?.toLowerCase() === address.toLowerCase()) return;
  }
  const chRes = await fetch('/api/share/challenge', { cache: 'no-store' });
  const ch = await chRes.json();
  if (!ch?.message) throw new Error(ch?.error || 'Could not start shared sign-in.');
  const signature = await signer.signMessage(ch.message);
  const loginRes = await fetch('/api/share/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ nonce: ch.nonce, signature })
  });
  const out = await loginRes.json();
  if (!loginRes.ok) throw new Error(out?.error || 'Shared wallet sign-in failed.');
}

export async function executeLiveContractTx(method, args, summaryText, reference = '') {
  if (!runtime.ready || !runtime.activeConfig || !runtime.contract || !runtime.provider) {
    throw new Error('Connect to the local blockchain node first.');
  }
  if (runtime.activeConfig.readOnly) {
    throw new Error('This archived registry is read-only. Select the active registry.');
  }
  if (typeof window === 'undefined' || !window.ethereum) {
    throw new Error('Connect MetaMask to submit blockchain transactions.');
  }

  let signer;
  let address;
  try {
    const browserProvider = new ethers.BrowserProvider(window.ethereum);
    await browserProvider.send('eth_requestAccounts', []);
    await ensureLiveChainSelected();
    signer = await browserProvider.getSigner();
    address = await signer.getAddress();
    await authorizeSharedIfNeeded(signer, address);
  } catch (err) {
    throw extractReadableContractError(err);
  }

  // Pre-flight simulation on the direct RPC provider so contract reverts yield exact custom errors
  let overrides = {};
  try {
    await runtime.contract[method].staticCall(...args, { from: address });
    const [est, expectedNonce] = await Promise.all([
      runtime.contract[method].estimateGas(...args, { from: address }),
      runtime.provider.getTransactionCount(address, 'latest')
    ]);
    overrides = { gasLimit: (est * 125n) / 100n, nonce: expectedNonce };
  } catch (simErr) {
    throw extractReadableContractError(simErr);
  }

  try {
    const writeContract = new ethers.Contract(runtime.activeConfig.address, runtime.activeConfig.abi, signer);
    const txResponse = await writeContract[method](...args, overrides);
    const receipt = await txResponse.wait();
    const block = await runtime.provider.getBlock(receipt.blockNumber);
    const timestamp = new Date(Number(block.timestamp) * 1000).toISOString();

    await syncConnectedAccountRoles(address);

    return {
      txHash: receipt.hash,
      blockNumber: Number(receipt.blockNumber),
      from: address,
      to: runtime.activeConfig.address,
      gasUsed: String(receipt.gasUsed ?? '0'),
      timestamp,
      eventName: method,
      reference,
      summary: summaryText,
      args,
      logs: receipt.logs
    };
  } catch (txErr) {
    throw extractReadableContractError(txErr);
  }
}

export async function getChainTimestamp() {
  if (!runtime.provider) return Math.floor(Date.now() / 1000);
  try {
    const blk = await runtime.provider.getBlock('latest');
    return Number(blk?.timestamp || Math.floor(Date.now() / 1000));
  } catch {
    return Math.floor(Date.now() / 1000);
  }
}

export async function signAndSaveProducerPlan({ batchNumericId, quantityScaled, unit, groups, account }) {
  if (typeof window === 'undefined' || !window.ethereum) {
    throw new Error('MetaMask is required to sign the producer packaging plan.');
  }
  const core = window.AgriPlanCore;
  if (!core) throw new Error('Packaging plan validator unavailable.');

  const normalizedPlan = core.normalize({ version: 1, unit: Number(unit), groups }, String(quantityScaled), Number(unit));
  const envelope = core.envelope({
    chainId: runtime.chainId,
    registry: runtime.activeConfig.address,
    batchId: String(batchNumericId),
    producer: account,
    quantity: String(quantityScaled),
    plan: normalizedPlan
  });

  const browserProvider = new ethers.BrowserProvider(window.ethereum);
  const signer = await browserProvider.getSigner();
  const signature = await signer.signMessage(core.message(envelope));

  const res = await fetch('/api/packaging-plans', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ envelope, signature })
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error || 'Could not save producer packaging plan.');
  return out.record;
}

export async function hydrateLiveLedgerState() {
  if (!runtime.ready || !runtime.provider || !runtime.contract || !runtime.activeConfig) {
    throw new Error('Live blockchain connection is not active.');
  }

  const block = await runtime.provider.getBlockNumber();
  const read = (method, ...args) => runtime.contract[method](...args, { blockTag: block });
  const logs = await runtime.provider.getLogs({
    address: runtime.activeConfig.address,
    fromBlock: Number(runtime.activeConfig.deploymentBlock || 0),
    toBlock: block
  });

  const events = logs
    .sort((a, b) => a.blockNumber - b.blockNumber || a.index - b.index)
    .map((log) => {
      try {
        return { ...log, decoded: runtime.contract.interface.parseLog(log) };
      } catch {
        return null;
      }
    })
    .filter((e) => e?.decoded);

  const blockTimes = new Map();
  async function eventMeta(e) {
    if (!e) return { txHash: '', block: 0, timestamp: '' };
    if (!blockTimes.has(e.blockNumber)) {
      const blk = await runtime.provider.getBlock(e.blockNumber);
      blockTimes.set(e.blockNumber, new Date(Number(blk.timestamp) * 1000).toISOString());
    }
    return {
      txHash: e.transactionHash,
      block: Number(e.blockNumber),
      timestamp: blockTimes.get(e.blockNumber)
    };
  }

  // Stakeholders
  const stakeholders = [];
  const adminAddr = runtime.activeConfig.admin;
  if (adminAddr) {
    const isAdmin = await read('hasRole', ethers.ZeroHash, adminAddr).catch(() => false);
    if (isAdmin) {
      stakeholders.push({
        name: 'Registry Administrator',
        address: adminAddr,
        role: 'admin',
        active: true,
        block: Number(runtime.activeConfig.deploymentBlock || 1),
        txHash: runtime.activeConfig.transactionHash || '',
        registeredAt: ''
      });
    }
  }

  const regEvents = events
    .filter((e) => e.decoded.name === 'StakeholderRegistered')
    .filter((e, idx, arr) => arr.findIndex((x) => x.decoded.args.wallet.toLowerCase() === e.decoded.args.wallet.toLowerCase()) === idx);

  for (const e of regEvents) {
    const address = e.decoded.args.wallet;
    const record = await read('getStakeholder', address);
    const profile = await resolveMetadata(record.profileCID);
    const evInfo = await eventMeta(e);
    let activeRole = '';
    let active = false;
    for (const key of ROLE_KEYS) {
      if (key === 'ADMIN') continue;
      if (await read('hasRole', ethers.id(`${key}_ROLE`), address)) {
        activeRole = ROLE_MAP[key];
        active = true;
        break;
      }
    }
    if (!activeRole) {
      const granted = events.find(
        (x) => x.decoded.name === 'RoleGranted' && x.decoded.args.account.toLowerCase() === address.toLowerCase()
      );
      if (granted) {
        const matched = ROLE_KEYS.find((k) => ethers.id(`${k}_ROLE`) === granted.decoded.args.role);
        activeRole = ROLE_MAP[matched] || 'farmer';
      } else {
        activeRole = 'farmer';
      }
    }
    stakeholders.push({
      name: profile.name || `Participant ${address.slice(0, 6)}`,
      address,
      role: activeRole,
      active,
      block: evInfo.block,
      txHash: evInfo.txHash,
      registeredAt: evInfo.timestamp
    });
  }

  const [nextInput, nextBatch, nextCert, nextReview, nextPkg] = await Promise.all([
    read('nextInputId'),
    read('nextBatchId'),
    read('nextCertificateId'),
    read('nextReviewId'),
    read('nextPackageId').catch(() => 1n)
  ]);

  // Inputs
  const inputs = [];
  for (let id = 1n; id < nextInput; id++) {
    const r = await read('getInput', id);
    const m = await resolveMetadata(r.metadataCID);
    const ev = events.find((e) => (e.decoded.name === 'InputRecorded' || e.decoded.name === 'InputImported') && e.decoded.args.inputId === id);
    const evInfo = await eventMeta(ev);
    inputs.push({
      id: formatChainId('INP', id),
      numericId: Number(id),
      type: m.type || ['Soil Conditioner', 'Nutrient Solution', 'Equipment'][Number(r.unit)],
      product: m.product || `Input ${id}`,
      qty: fromChainQty(r.quantity, Number(r.unit)),
      unit: Number(r.unit),
      date: m.date || new Date(Number(r.createdAt) * 1000).toISOString().slice(0, 10),
      compliance: ['Pending', 'Compliant', 'NonCompliant'][Number(r.compliance)] || 'Pending',
      supplierWallet: r.supplier,
      farmerWallet: r.farmer,
      field: m.field || 'Registered Field',
      cid: r.metadataCID,
      evidenceName: m.evidence?.name || '',
      notes: m.notes || '',
      block: evInfo.block,
      txHash: evInfo.txHash,
      createdAt: evInfo.timestamp || new Date(Number(r.createdAt) * 1000).toISOString()
    });
  }

  // Certificates
  const certs = [];
  for (let id = 1n; id < nextCert; id++) {
    const r = await read('getCertificate', id);
    const [m, valid] = await Promise.all([resolveMetadata(r.evidenceCID), read('isCertificateValid', id)]);
    const ev = events.find((e) => e.decoded.name === 'CertificateIssued' && e.decoded.args.certificateId === id);
    const evInfo = await eventMeta(ev);
    const expiryIso = new Date(Number(r.expiresAt) * 1000).toISOString().slice(0, 10);
    const status = r.revoked
      ? 'Revoked'
      : Number(r.expiresAt) * 1000 <= Date.now()
        ? 'Expired'
        : valid
          ? 'Active'
          : 'Superseded';
    certs.push({
      id: formatChainId('CERT', id),
      numericId: Number(id),
      batchId: formatChainId('BATCH', r.batchId),
      certType: m.certType || CERT_TYPE_LABELS[Number(r.certificateType)] || 'Quality Assurance',
      body: m.body || r.issuer,
      expiry: expiryIso,
      status,
      cid: r.evidenceCID,
      evidenceName: m.evidence?.name || 'on-chain-evidence',
      hasIpfsDoc: Boolean(m.evidence?.cid && String(r.evidenceCID).startsWith('ipfs://')),
      notes: m.notes || '',
      issuedBy: r.issuer,
      block: evInfo.block,
      txHash: evInfo.txHash,
      createdAt: evInfo.timestamp || new Date(Number(r.createdAt) * 1000).toISOString()
    });
  }

  // Reviews map
  const reviewsByBatch = new Map();
  for (let id = 1n; id < nextReview; id++) {
    const r = await read('getReview', id);
    const m = await resolveMetadata(r.assessmentCID);
    const ev = events.find((e) => e.decoded.name === 'BatchReviewed' && e.decoded.args.reviewId === id);
    const evInfo = await eventMeta(ev);
    const batchId = formatChainId('BATCH', r.batchId);
    reviewsByBatch.set(batchId, {
      numericId: Number(id),
      status: Number(r.decision) === 1 ? 'Approved' : 'Changes requested',
      notes: m.notes || `Assessment ref: ${r.assessmentCID}`,
      reviewedAt: evInfo.timestamp || new Date(Number(r.createdAt) * 1000).toISOString(),
      certifierWallet: r.certifier
    });
  }

  // Batches
  const batches = [];
  for (let id = 1n; id < nextBatch; id++) {
    const [r, prod, pack] = await Promise.all([
      read('getBatch', id),
      read('getProduct', id),
      read('getPacking', id)
    ]);
    const [meta, prodMeta, facMeta, packMeta] = await Promise.all([
      resolveMetadata(r.metadataCID),
      resolveMetadata(prod.productionEvidenceCID),
      pack.facilityCID ? resolveMetadata(pack.facilityCID) : Promise.resolve({}),
      pack.evidenceCID ? resolveMetadata(pack.evidenceCID) : Promise.resolve({})
    ]);

    let producerPlan = [];
    if (meta.producerPlan) {
      try {
        const parsed = typeof meta.producerPlan === 'string' ? JSON.parse(meta.producerPlan) : meta.producerPlan;
        if (Array.isArray(parsed)) producerPlan = parsed;
      } catch {
        producerPlan = [];
      }
    }
    if (!producerPlan.length) {
      try {
        const planRes = await fetchJsonNoStore(`/api/packaging-plans?batch=${id}&registry=${runtime.activeConfig.address}`);
        if (planRes?.record?.envelope?.plan?.groups) {
          producerPlan = planRes.record.envelope.plan.groups.map((g) => ({
            kind: g.kind,
            size: fromChainQty(g.size, Number(prod.unit)),
            count: Number(g.count)
          }));
        }
      } catch {
        // Optional plan record
      }
    }

    const batchId = formatChainId('BATCH', id);
    const ev = events.find((e) => e.decoded.name === 'BatchRegistered' && e.decoded.args.batchId === id);
    const facEv = events.find((e) => e.decoded.name === 'FacilityReceived' && e.decoded.args.batchId === id);
    const packEv = events.find((e) => e.decoded.name === 'BatchPacked' && e.decoded.args.batchId === id);
    const relEv = events.find((e) => e.decoded.name === 'PackingReleased' && e.decoded.args.batchId === id);
    const [evInfo, facInfo, packInfo, relInfo] = await Promise.all([
      eventMeta(ev),
      eventMeta(facEv),
      eventMeta(packEv),
      eventMeta(relEv)
    ]);

    const review = reviewsByBatch.get(batchId) || { status: 'Pending', notes: '', reviewedAt: '', certifierWallet: '' };
    const unit = Number(prod.unit);
    const quantity = fromChainQty(prod.quantity, unit);
    const inputIds = r.inputIds.map((n) => formatChainId('INP', n));

    batches.push({
      id: batchId,
      numericId: Number(id),
      category: CATEGORIES[Number(prod.category)] || 'Coffee',
      name: meta.name || `Batch ${id}`,
      variety: meta.variety || 'Single-Origin Cultivar',
      quantity,
      unit,
      harvest: new Date(Number(r.harvestTime) * 1000).toISOString().slice(0, 10),
      location: meta.location || 'Hadramout, Yemen',
      gi: meta.gi || meta.location || 'Hadramout Region',
      details: meta.productDetails || prodMeta.notes || 'On-chain batch record',
      inputIds,
      noExternalInputs: inputIds.length === 0,
      noExternalReason: prodMeta.inputReason || '',
      assurance: Number(prod.assurance),
      farmerWallet: r.farmer,
      certifierWallet: meta.assignedCertifier || review.certifierWallet || stakeholders.find((s) => s.role === 'certifier' && s.active)?.address || '',
      packagerWallet: pack.packager !== ZERO_ADDRESS ? pack.packager : (Number(prod.assurance) === 0 ? r.farmer : ''),
      certifierAssignedOnChain: pack.certifier !== ZERO_ADDRESS,
      producerPlan,
      review,
      packing: {
        received: Boolean(pack.received),
        receivedQty: pack.received ? quantity : 0,
        receivedAt: facInfo.timestamp,
        packed: Boolean(pack.packed),
        packedAt: packInfo.timestamp,
        packingNotes: packMeta.notes || facMeta.notes || '',
        released: Boolean(pack.released),
        releasedAt: relInfo.timestamp,
        onHold: Boolean(pack.onHold),
        cancelled: Boolean(pack.cancelled)
      },
      photoDataUrl: meta.photoRef || '',
      block: evInfo.block,
      txHash: evInfo.txHash,
      createdAt: evInfo.timestamp || new Date(Number(r.createdAt) * 1000).toISOString()
    });
  }

  // Packages & Checkpoints
  const packages = [];
  for (let id = 1n; id < nextPkg; id++) {
    const j = await read('getPackageJourney', id);
    const pkgId = formatChainId('PKG', id);
    const batchId = formatChainId('BATCH', j.batchId);
    const parentBatch = batches.find((b) => b.id === batchId);
    const unit = parentBatch?.unit ?? 0;

    const cpEvents = events.filter((e) => e.decoded.name === 'PackageCheckpoint' && e.decoded.args.packageId === id);
    const rxEvent = events.find((e) => e.decoded.name === 'PackageReceived' && e.decoded.args.packageId === id);
    const checkpoints = [];

    for (const cp of cpEvents) {
      const cpMeta = await resolveMetadata(cp.decoded.args.locationCID);
      const evInfo = await eventMeta(cp);
      const custodyNum = Number(cp.decoded.args.custody);
      const actionLabel = custodyNum === 2 ? 'Delivered' : checkpoints.length === 0 ? 'Collected' : 'In Transit';
      checkpoints.push({
        action: actionLabel,
        location: cpMeta.location || cp.decoded.args.locationCID,
        temperature: Number(cp.decoded.args.temperatureCentiC) / 100,
        humidity: Number(cp.decoded.args.humidityBasisPoints) / 100,
        timestamp: evInfo.timestamp,
        txHash: evInfo.txHash,
        block: evInfo.block
      });
    }

    let outlet = '';
    if (rxEvent) {
      const rxMeta = await resolveMetadata(rxEvent.decoded.args.outletCID);
      const rxInfo = await eventMeta(rxEvent);
      outlet = rxMeta.outlet || rxEvent.decoded.args.outletCID;
      checkpoints.push({
        action: 'Received',
        location: outlet,
        temperature: null,
        humidity: null,
        timestamp: rxInfo.timestamp,
        txHash: rxInfo.txHash,
        block: rxInfo.block
      });
    }

    const issueMeta = j.issueCID ? await resolveMetadata(j.issueCID) : {};
    const resMeta = j.resolutionCID ? await resolveMetadata(j.resolutionCID) : {};

    packages.push({
      id: pkgId,
      numericId: Number(id),
      batchId,
      seal: j.seal,
      quantity: fromChainQty(j.quantity, unit),
      custody: Number(j.custody),
      transporterWallet: j.transporter === ZERO_ADDRESS ? '' : j.transporter,
      retailerWallet: j.retailer === ZERO_ADDRESS ? '' : j.retailer,
      outlet,
      onHold: Boolean(j.onHold),
      cancelled: Boolean(j.cancelled),
      issueNotes: issueMeta.notes || j.issueCID || '',
      resolutionNotes: resMeta.notes || j.resolutionCID || '',
      checkpoints
    });
  }

  // Transactions feed
  const transactions = [];
  for (const e of events) {
    const evInfo = await eventMeta(e);
    const args = e.decoded.args;
    const rawBatchId = args.batchId !== undefined ? formatChainId('BATCH', args.batchId) : '';
    const ref = args.packageId !== undefined
      ? formatChainId('PKG', args.packageId)
      : args.certificateId !== undefined
        ? formatChainId('CERT', args.certificateId)
        : args.inputId !== undefined
          ? formatChainId('INP', args.inputId)
          : rawBatchId || args.wallet || args.account || '';
    const txReceipt = await runtime.provider.getTransaction(e.transactionHash).catch(() => null);
    transactions.push({
      txHash: e.transactionHash,
      blockNumber: evInfo.block,
      from: txReceipt?.from || runtime.activeConfig.admin || ZERO_ADDRESS,
      to: runtime.activeConfig.address,
      gasUsed: '—',
      timestamp: evInfo.timestamp,
      eventName: e.decoded.name,
      reference: String(ref),
      batchId: rawBatchId,
      summary: `${e.decoded.name} (${ref})`,
      args: Object.fromEntries(
        Object.entries(args.toObject ? args.toObject() : {}).map(([k, v]) => [k, typeof v === 'bigint' ? v.toString() : v])
      )
    });
  }

  const activeWallets = {};
  for (const role of Object.values(ROLE_MAP)) {
    if (runtime.connectedAccount && runtime.connectedRoles.includes(role)) {
      activeWallets[role] = runtime.connectedAccount;
    } else {
      activeWallets[role] = stakeholders.find((s) => s.role === role && s.active)?.address || '';
    }
  }

  return {
    blockHeight: block,
    nextIds: {
      input: Number(nextInput),
      batch: Number(nextBatch),
      cert: Number(nextCert),
      package: Number(nextPkg)
    },
    activeWallets,
    stakeholders,
    inputs,
    batches,
    certs,
    packages,
    transactions
  };
}

export function getLiveRuntimeInfo() {
  return {
    ready: runtime.ready,
    checking: runtime.checking,
    rpcUrl: runtime.rpcUrl,
    shared: runtime.shared,
    chainId: runtime.chainId,
    address: runtime.activeConfig?.address || '',
    version: runtime.activeConfig?.version || 5,
    readOnly: Boolean(runtime.activeConfig?.readOnly),
    configs: runtime.configs,
    connectedAccount: runtime.connectedAccount,
    connectedRoles: runtime.connectedRoles,
    storageInfo: runtime.storageInfo,
    error: runtime.error
  };
}
