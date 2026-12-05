import { ethers } from 'ethers';
import {
  connectLiveMetaMask,
  executeLiveContractTx,
  extractReadableContractError,
  formatChainId,
  getChainTimestamp,
  getLiveRuntimeInfo,
  hydrateLiveLedgerState,
  numericChainId,
  probeChainConnection,
  saveMetadataRef,
  signAndSaveProducerPlan,
  switchLiveMetaMaskAccount,
  toChainQty,
  uploadEvidenceFile
} from './liveBridge.js';
import { formatQuantity, todayISO } from './utils.js';

const STORAGE_KEY = 'agrichain_registry_v5_ledger';
export const CONTRACT_ADDRESS = '0x5FbDB2315678afecb367f032d93F642f64180aa3';
export const CHAIN_ID = 31337;

export const ROLE_META = {
  admin: { key: 'ADMIN', label: 'Administrator', summary: 'Stakeholder registry and role access control' },
  supplier: { key: 'SUPPLIER', label: 'Input Supplier', summary: 'Agricultural inputs, colonies, and compliance records' },
  farmer: { key: 'FARMER', label: 'Producer', summary: 'Batch registration, packaging plans, and dispatch assignment' },
  certifier: { key: 'CERTIFIER', label: 'Certifier', summary: 'Compliance inspection, digital certificates, and hold resolution' },
  packager: { key: 'PACKAGER', label: 'Packager', summary: 'Facility receipt, tamper-evident sealing, and lot release' },
  transporter: { key: 'TRANSPORTER', label: 'Transporter', summary: 'Collection checks, transit telemetry, and delivery handovers' },
  retailer: { key: 'RETAILER', label: 'Retailer', summary: 'Retail receipt confirmation and consumer QR seal labels' }
};

function pseudoHash(seed) {
  let h = 2166136261;
  const s = String(seed);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const hex = (n) => (n >>> 0).toString(16).padStart(8, '0');
  return '0x' + hex(h) + hex(h * 3 + 7) + hex(h * 11 + 19) + hex(h * 29 + 41) + hex(h * 53 + 97) + hex(h * 71 + 13) + hex(h * 89 + 31) + hex(h * 101 + 59);
}

function pseudoCid(seed) {
  const chars = 'abcdefghijklmnopqrstuvwxyz234567';
  let out = 'bafybei';
  let h = 5381;
  const s = String(seed);
  for (let i = 0; i < s.length; i++) h = (h * 33) ^ s.charCodeAt(i);
  for (let i = 0; i < 42; i++) {
    h = Math.imul(h ^ (i + 17), 16777619);
    out += chars[Math.abs(h) % chars.length];
  }
  return out;
}

function createInitialState() {
  const stakeholders = [
    {
      name: 'Hadramout Agricultural Authority',
      address: '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266',
      role: 'admin',
      active: true,
      block: 1,
      txHash: pseudoHash('stakeholder-admin-1'),
      registeredAt: '2026-08-01T08:00:00Z'
    },
    {
      name: 'Wadi Agro & Apiary Inputs',
      address: '0x70997970C51812dc3A010C7d01b50e0d17dc79C8',
      role: 'supplier',
      active: true,
      block: 2,
      txHash: pseudoHash('stakeholder-supplier-2'),
      registeredAt: '2026-08-01T08:15:00Z'
    },
    {
      name: 'Al-Kaf Sidr Apiaries',
      address: '0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC',
      role: 'farmer',
      active: true,
      block: 3,
      txHash: pseudoHash('stakeholder-farmer-3'),
      registeredAt: '2026-08-01T08:30:00Z'
    },
    {
      name: 'Haraz Heritage Coffee Co-op',
      address: '0x9965507D1a55bcC2695C58ba16FB37d819B0A4dc',
      role: 'farmer',
      active: true,
      block: 4,
      txHash: pseudoHash('stakeholder-farmer-4'),
      registeredAt: '2026-08-01T08:45:00Z'
    },
    {
      name: 'Yemen Organic & GI Certifiers',
      address: '0x90F79bf6EB2c4f870365E785982E1f101E93b906',
      role: 'certifier',
      active: true,
      block: 5,
      txHash: pseudoHash('stakeholder-certifier-5'),
      registeredAt: '2026-08-01T09:00:00Z'
    },
    {
      name: 'Hadramout Central Packhouse',
      address: '0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65',
      role: 'packager',
      active: true,
      block: 6,
      txHash: pseudoHash('stakeholder-packager-6'),
      registeredAt: '2026-08-01T09:15:00Z'
    },
    {
      name: 'Arabia Cold-Chain Logistics',
      address: '0x976EA74026E726554dB657fA54763abd0C3a0aa9',
      role: 'transporter',
      active: true,
      block: 7,
      txHash: pseudoHash('stakeholder-transporter-7'),
      registeredAt: '2026-08-01T09:30:00Z'
    },
    {
      name: 'Al-Mukalla Fine Provisions',
      address: '0x14dC79964da2C08b23698B3D3cc7Ca32193d9955',
      role: 'retailer',
      active: true,
      block: 8,
      txHash: pseudoHash('stakeholder-retailer-8'),
      registeredAt: '2026-08-01T09:45:00Z'
    }
  ];

  const inputs = [
    {
      id: 'INP-001',
      type: 'Beehive equipment',
      product: 'Seasoned Cedar Langstroth Frames',
      qty: 24,
      unit: 2,
      date: '2026-09-10',
      compliance: 'Compliant',
      supplierWallet: '0x70997970C51812dc3A010C7d01b50e0d17dc79C8',
      farmerWallet: '0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC',
      field: 'Wadi Do\u2019an Apiary Sector B',
      cid: pseudoCid('INP-001'),
      evidenceName: 'cedar-apiary-inspection.txt',
      notes: 'Untreated cedar frames verified free of synthetic wax residues.',
      block: 11,
      txHash: pseudoHash('input-1'),
      createdAt: '2026-09-10T10:15:00Z'
    },
    {
      id: 'INP-002',
      type: 'Organic Fertiliser',
      product: 'Composted Terraced Humus Blend',
      qty: 180,
      unit: 0,
      date: '2026-09-18',
      compliance: 'Compliant',
      supplierWallet: '0x70997970C51812dc3A010C7d01b50e0d17dc79C8',
      farmerWallet: '0x9965507D1a55bcC2695C58ba16FB37d819B0A4dc',
      field: 'Haraz Stone Terrace Plot 04',
      cid: pseudoCid('INP-002'),
      evidenceName: 'organic-compost-analysis.txt',
      notes: 'OMRI-equivalent natural mountain compost with zero synthetic nitrogen.',
      block: 12,
      txHash: pseudoHash('input-2'),
      createdAt: '2026-09-18T11:30:00Z'
    },
    {
      id: 'INP-003',
      type: 'Soil Conditioner',
      product: 'Wadi Silt & Palm Fiber Mulch',
      qty: 120,
      unit: 0,
      date: '2026-09-25',
      compliance: 'Compliant',
      supplierWallet: '0x70997970C51812dc3A010C7d01b50e0d17dc79C8',
      farmerWallet: '0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC',
      field: 'Seiyun Palm Grove Parcel 12',
      cid: pseudoCid('INP-003'),
      evidenceName: 'oasis-mulch-compliance.txt',
      notes: 'Natural moisture-retaining palm fiber mulch for Khlas palms.',
      block: 13,
      txHash: pseudoHash('input-3'),
      createdAt: '2026-09-25T09:10:00Z'
    }
  ];

  const batches = [
    {
      id: 'BATCH-001',
      numericId: 1,
      category: 'Honey',
      name: 'Wadi Do\u2019an Royal Sidr Honey',
      variety: 'Monofloral Ziziphus Sidr',
      quantity: 40,
      unit: 1,
      harvest: '2026-10-14',
      location: 'Wadi Do\u2019an, Hadramout, Yemen',
      gi: 'Wadi Do\u2019an Sidr GI Zone',
      details: 'Autumn-harvested raw unheated Sidr honey, cold-strained at 26\u00b0C with 16.4% moisture.',
      inputIds: ['INP-001'],
      noExternalInputs: false,
      noExternalReason: '',
      assurance: 1,
      farmerWallet: '0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC',
      certifierWallet: '0x90F79bf6EB2c4f870365E785982E1f101E93b906',
      packagerWallet: '0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65',
      producerPlan: [
        { kind: 'Jar', size: 20, count: 2 }
      ],
      review: {
        status: 'Approved',
        notes: 'Apiary logs, pollen microscopy, and cedar frame inputs verified.',
        reviewedAt: '2026-10-16T10:00:00Z',
        certifierWallet: '0x90F79bf6EB2c4f870365E785982E1f101E93b906'
      },
      packing: {
        received: true,
        receivedQty: 40,
        receivedAt: '2026-10-17T08:45:00Z',
        packed: true,
        packedAt: '2026-10-17T14:20:00Z',
        packingNotes: 'Sealed into two 20 L food-grade bulk glass carboys with serialized tamper-evident neck seals.',
        released: true,
        releasedAt: '2026-10-18T09:10:00Z',
        onHold: false,
        cancelled: false
      },
      photoDataUrl: '',
      qualityStandards: ['organic', 'gi', 'food-safety', 'controlled-seal'],
      block: 16,
      txHash: pseudoHash('batch-1'),
      createdAt: '2026-10-14T15:00:00Z'
    },
    {
      id: 'BATCH-002',
      numericId: 2,
      category: 'Coffee',
      name: 'Haraz Highland Peaberry Lot 08',
      variety: 'Udaini & Dawairi Arabica',
      quantity: 120,
      unit: 0,
      harvest: '2026-10-22',
      location: 'Al Mukalla Export Hub / Haraz, Yemen',
      gi: 'Yemen Heritage Terrace GI',
      details: 'Natural sun-dried whole cherry process on raised beds for 22 days; moisture 10.8%.',
      inputIds: ['INP-002'],
      noExternalInputs: false,
      noExternalReason: '',
      assurance: 1,
      farmerWallet: '0x9965507D1a55bcC2695C58ba16FB37d819B0A4dc',
      certifierWallet: '0x90F79bf6EB2c4f870365E785982E1f101E93b906',
      packagerWallet: '0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65',
      producerPlan: [
        { kind: 'Bag', size: 60, count: 2 }
      ],
      review: {
        status: 'Approved',
        notes: 'Terrace harvest log and organic compost trail approved.',
        reviewedAt: '2026-10-24T11:15:00Z',
        certifierWallet: '0x90F79bf6EB2c4f870365E785982E1f101E93b906'
      },
      packing: {
        received: true,
        receivedQty: 120,
        receivedAt: '2026-10-25T09:00:00Z',
        packed: true,
        packedAt: '2026-10-25T15:40:00Z',
        packingNotes: 'Hermetically sealed GrainPro-lined jute bags.',
        released: true,
        releasedAt: '2026-10-26T08:00:00Z',
        onHold: false,
        cancelled: false
      },
      photoDataUrl: '',
      qualityStandards: ['organic', 'fair-trade', 'gi', 'controlled-seal'],
      block: 22,
      txHash: pseudoHash('batch-2'),
      createdAt: '2026-10-22T12:30:00Z'
    },
    {
      id: 'BATCH-003',
      numericId: 3,
      category: 'Dates',
      name: 'Seiyun Oasis Khlas Harvest',
      variety: 'Khlas Hadramout Grade A',
      quantity: 80,
      unit: 0,
      harvest: '2026-10-28',
      location: 'Seiyun, Hadramout, Yemen',
      gi: 'Wadi Hadramout Oasis GI',
      details: 'Hand-sorted oasis dates cured under shade canopies; zero added syrup or preservatives.',
      inputIds: ['INP-003'],
      noExternalInputs: false,
      noExternalReason: '',
      assurance: 0,
      farmerWallet: '0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC',
      certifierWallet: '0x90F79bf6EB2c4f870365E785982E1f101E93b906',
      packagerWallet: '0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC',
      producerPlan: [
        { kind: 'Box', size: 80, count: 1 }
      ],
      review: {
        status: 'Approved',
        notes: 'Standard producer-packed oasis harvest compliant.',
        reviewedAt: '2026-10-29T10:30:00Z',
        certifierWallet: '0x90F79bf6EB2c4f870365E785982E1f101E93b906'
      },
      packing: {
        received: true,
        receivedQty: 80,
        receivedAt: '2026-10-29T10:30:00Z',
        packed: true,
        packedAt: '2026-10-30T13:00:00Z',
        packingNotes: 'Producer-sealed food-grade date crates.',
        released: true,
        releasedAt: '2026-10-30T14:00:00Z',
        onHold: false,
        cancelled: false
      },
      photoDataUrl: '',
      qualityStandards: ['fair-trade', 'gi', 'food-safety'],
      block: 28,
      txHash: pseudoHash('batch-3'),
      createdAt: '2026-10-28T09:00:00Z'
    },
    {
      id: 'BATCH-004',
      numericId: 4,
      category: 'Honey',
      name: 'Tarim Monsoon Sidr Reserve',
      variety: 'Wild Sidr Blossom',
      quantity: 25,
      unit: 1,
      harvest: '2026-11-18',
      location: 'Tarim, Hadramout, Yemen',
      gi: 'Wadi Do\u2019an Sidr GI Zone',
      details: 'Late-season highland blossom harvest from established wild apiary colonies; no supplemental feed.',
      inputIds: [],
      noExternalInputs: true,
      noExternalReason: 'Established wild foraging colonies on native Sidr groves with no purchased feed or treatments.',
      assurance: 1,
      farmerWallet: '0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC',
      certifierWallet: '0x90F79bf6EB2c4f870365E785982E1f101E93b906',
      packagerWallet: '0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65',
      producerPlan: [
        { kind: 'Jar', size: 12.5, count: 2 }
      ],
      review: {
        status: 'Pending',
        notes: '',
        reviewedAt: '',
        certifierWallet: ''
      },
      packing: {
        received: false,
        receivedQty: 0,
        receivedAt: '',
        packed: false,
        packedAt: '',
        packingNotes: '',
        released: false,
        releasedAt: '',
        onHold: false,
        cancelled: false
      },
      photoDataUrl: '',
      qualityStandards: ['organic', 'gi', 'controlled-seal'],
      block: 35,
      txHash: pseudoHash('batch-4'),
      createdAt: '2026-11-18T11:00:00Z'
    }
  ];

  const certs = [
    {
      id: 'CERT-001',
      batchId: 'BATCH-001',
      certType: 'Geographical Indication (GI)',
      body: 'Yemen Organic & GI Certifiers',
      expiry: '2027-10-18',
      status: 'Active',
      cid: pseudoCid('CERT-001'),
      evidenceName: 'sidr-gi-certificate-batch001.pdf',
      notes: 'Pollen count 84% Ziziphus spina-christi; zero antibiotic residue detected.',
      issuedBy: '0x90F79bf6EB2c4f870365E785982E1f101E93b906',
      block: 19,
      txHash: pseudoHash('cert-1'),
      createdAt: '2026-10-18T08:30:00Z'
    },
    {
      id: 'CERT-002',
      batchId: 'BATCH-002',
      certType: 'Organic & Single-Origin',
      body: 'Yemen Organic & GI Certifiers',
      expiry: '2027-10-26',
      status: 'Active',
      cid: pseudoCid('CERT-002'),
      evidenceName: 'haraz-arabica-lot08-cert.pdf',
      notes: 'Moisture 10.8%, zero primary defects, traceable to Haraz Terrace Plot 04.',
      issuedBy: '0x90F79bf6EB2c4f870365E785982E1f101E93b906',
      block: 25,
      txHash: pseudoHash('cert-2'),
      createdAt: '2026-10-26T07:30:00Z'
    },
    {
      id: 'CERT-003',
      batchId: 'BATCH-003',
      certType: 'Food Safety & Oasis Origin',
      body: 'Yemen Organic & GI Certifiers',
      expiry: '2027-10-30',
      status: 'Active',
      cid: pseudoCid('CERT-003'),
      evidenceName: 'seiyun-khlas-safety-cert.pdf',
      notes: 'Aflatoxin-free screening passed; natural sun curing verified.',
      issuedBy: '0x90F79bf6EB2c4f870365E785982E1f101E93b906',
      block: 30,
      txHash: pseudoHash('cert-3'),
      createdAt: '2026-10-30T11:45:00Z'
    }
  ];

  const packages = [
    {
      id: 'PKG-001',
      batchId: 'BATCH-001',
      seal: 'HAD-HONEY-001',
      quantity: 20,
      custody: 3, // 0: Ready, 1: InTransit, 2: Delivered, 3: Received
      transporterWallet: '0x976EA74026E726554dB657fA54763abd0C3a0aa9',
      retailerWallet: '0x14dC79964da2C08b23698B3D3cc7Ca32193d9955',
      outlet: 'Al-Mukalla Fine Provisions — Corniche Flagship',
      onHold: false,
      cancelled: false,
      issueNotes: '',
      resolutionNotes: '',
      checkpoints: [
        {
          action: 'Collected',
          location: 'Hadramout Central Packhouse, Seiyun',
          temperature: 22.4,
          humidity: 48,
          timestamp: '2026-10-19T07:30:00Z',
          txHash: pseudoHash('pkg1-collect'),
          block: 20
        },
        {
          action: 'In Transit',
          location: 'Shibam Highway Cold Checkpoint',
          temperature: 21.8,
          humidity: 46,
          timestamp: '2026-10-19T12:10:00Z',
          txHash: pseudoHash('pkg1-transit'),
          block: 21
        },
        {
          action: 'Delivered',
          location: 'Al-Mukalla Distribution Bay',
          temperature: 22.1,
          humidity: 51,
          timestamp: '2026-10-20T09:05:00Z',
          txHash: pseudoHash('pkg1-deliver'),
          block: 22
        },
        {
          action: 'Received',
          location: 'Al-Mukalla Fine Provisions — Corniche Flagship',
          temperature: null,
          humidity: null,
          timestamp: '2026-10-20T11:45:00Z',
          txHash: pseudoHash('pkg1-receive'),
          block: 23
        }
      ]
    },
    {
      id: 'PKG-002',
      batchId: 'BATCH-001',
      seal: 'HAD-HONEY-002',
      quantity: 20,
      custody: 1, // InTransit
      transporterWallet: '0x976EA74026E726554dB657fA54763abd0C3a0aa9',
      retailerWallet: '0x14dC79964da2C08b23698B3D3cc7Ca32193d9955',
      outlet: '',
      onHold: false,
      cancelled: false,
      issueNotes: '',
      resolutionNotes: '',
      checkpoints: [
        {
          action: 'Collected',
          location: 'Hadramout Central Packhouse, Seiyun',
          temperature: 22.6,
          humidity: 49,
          timestamp: '2026-10-21T08:00:00Z',
          txHash: pseudoHash('pkg2-collect'),
          block: 24
        }
      ]
    },
    {
      id: 'PKG-003',
      batchId: 'BATCH-002',
      seal: 'HAD-COFFEE-001',
      quantity: 60,
      custody: 2, // Delivered (ready for Retailer receipt!)
      transporterWallet: '0x976EA74026E726554dB657fA54763abd0C3a0aa9',
      retailerWallet: '0x14dC79964da2C08b23698B3D3cc7Ca32193d9955',
      outlet: '',
      onHold: false,
      cancelled: false,
      issueNotes: '',
      resolutionNotes: '',
      checkpoints: [
        {
          action: 'Collected',
          location: 'Hadramout Central Packhouse, Seiyun',
          temperature: 20.5,
          humidity: 52,
          timestamp: '2026-10-27T06:40:00Z',
          txHash: pseudoHash('pkg3-collect'),
          block: 26
        },
        {
          action: 'Delivered',
          location: 'Al-Mukalla Retail Receiving Dock',
          temperature: 21.2,
          humidity: 54,
          timestamp: '2026-10-27T16:15:00Z',
          txHash: pseudoHash('pkg3-deliver'),
          block: 27
        }
      ]
    },
    {
      id: 'PKG-004',
      batchId: 'BATCH-002',
      seal: 'HAD-COFFEE-002',
      quantity: 60,
      custody: 0, // Ready for Transporter collection!
      transporterWallet: '0x976EA74026E726554dB657fA54763abd0C3a0aa9',
      retailerWallet: '0x14dC79964da2C08b23698B3D3cc7Ca32193d9955',
      outlet: '',
      onHold: false,
      cancelled: false,
      issueNotes: '',
      resolutionNotes: '',
      checkpoints: []
    },
    {
      id: 'PKG-005',
      batchId: 'BATCH-003',
      seal: 'HAD-DATES-001',
      quantity: 80,
      custody: 3, // Received
      transporterWallet: '0x976EA74026E726554dB657fA54763abd0C3a0aa9',
      retailerWallet: '0x14dC79964da2C08b23698B3D3cc7Ca32193d9955',
      outlet: 'Al-Mukalla Fine Provisions — Seiyun Counter',
      onHold: false,
      cancelled: false,
      issueNotes: '',
      resolutionNotes: '',
      checkpoints: [
        {
          action: 'Collected',
          location: 'Seiyun Oasis Packing Shed',
          temperature: 19.4,
          humidity: 44,
          timestamp: '2026-10-31T07:15:00Z',
          txHash: pseudoHash('pkg5-collect'),
          block: 31
        },
        {
          action: 'Delivered',
          location: 'Al-Mukalla Fine Provisions',
          temperature: 20.1,
          humidity: 46,
          timestamp: '2026-10-31T15:00:00Z',
          txHash: pseudoHash('pkg5-deliver'),
          block: 32
        },
        {
          action: 'Received',
          location: 'Al-Mukalla Fine Provisions — Seiyun Counter',
          temperature: null,
          humidity: null,
          timestamp: '2026-10-31T17:10:00Z',
          txHash: pseudoHash('pkg5-receive'),
          block: 33
        }
      ]
    }
  ];

  const transactions = [
    {
      txHash: inputs[0].txHash,
      blockNumber: 11,
      from: inputs[0].supplierWallet,
      to: CONTRACT_ADDRESS,
      gasUsed: '142810',
      timestamp: inputs[0].createdAt,
      eventName: 'InputRecorded',
      reference: 'INP-001',
      batchId: 'BATCH-001',
      summary: 'Recorded Beehive equipment (24 items) for Al-Kaf Sidr Apiaries',
      args: { inputId: 'INP-001', supplier: inputs[0].supplierWallet, farmer: inputs[0].farmerWallet, quantity: '24 items' }
    },
    {
      txHash: batches[0].txHash,
      blockNumber: 16,
      from: batches[0].farmerWallet,
      to: CONTRACT_ADDRESS,
      gasUsed: '218440',
      timestamp: batches[0].createdAt,
      eventName: 'BatchRegistered',
      reference: 'BATCH-001',
      batchId: 'BATCH-001',
      summary: 'Registered Wadi Do\u2019an Royal Sidr Honey (40 L · Controlled)',
      args: { batchId: 'BATCH-001', category: 'Honey', quantity: '40 L', assurance: 'Controlled' }
    },
    {
      txHash: certs[0].txHash,
      blockNumber: 19,
      from: certs[0].issuedBy,
      to: CONTRACT_ADDRESS,
      gasUsed: '164920',
      timestamp: certs[0].createdAt,
      eventName: 'CertificateIssued',
      reference: 'CERT-001',
      batchId: 'BATCH-001',
      summary: 'Issued Geographical Indication certificate CERT-001 for BATCH-001',
      args: { certificateId: 'CERT-001', batchId: 'BATCH-001', expiry: '2027-10-18', cid: certs[0].cid }
    },
    {
      txHash: packages[0].checkpoints[0].txHash,
      blockNumber: 20,
      from: packages[0].transporterWallet,
      to: CONTRACT_ADDRESS,
      gasUsed: '119305',
      timestamp: packages[0].checkpoints[0].timestamp,
      eventName: 'PackageCheckpoint',
      reference: 'PKG-001',
      batchId: 'BATCH-001',
      summary: 'Collected HAD-HONEY-001 at Hadramout Central Packhouse (22.4\u00b0C)',
      args: { packageId: 'PKG-001', seal: 'HAD-HONEY-001', custody: 'InTransit', tempC: 22.4 }
    },
    {
      txHash: packages[0].checkpoints[3].txHash,
      blockNumber: 23,
      from: packages[0].retailerWallet,
      to: CONTRACT_ADDRESS,
      gasUsed: '108640',
      timestamp: packages[0].checkpoints[3].timestamp,
      eventName: 'PackageReceived',
      reference: 'PKG-001',
      batchId: 'BATCH-001',
      summary: 'Retail receipt confirmed for HAD-HONEY-001 at Al-Mukalla Fine Provisions',
      args: { packageId: 'PKG-001', seal: 'HAD-HONEY-001', outlet: packages[0].outlet }
    },
    {
      txHash: batches[1].txHash,
      blockNumber: 22,
      from: batches[1].farmerWallet,
      to: CONTRACT_ADDRESS,
      gasUsed: '215120',
      timestamp: batches[1].createdAt,
      eventName: 'BatchRegistered',
      reference: 'BATCH-002',
      batchId: 'BATCH-002',
      summary: 'Registered Haraz Highland Peaberry Lot 08 (120 kg · Controlled)',
      args: { batchId: 'BATCH-002', category: 'Coffee', quantity: '120 kg', assurance: 'Controlled' }
    },
    {
      txHash: certs[1].txHash,
      blockNumber: 25,
      from: certs[1].issuedBy,
      to: CONTRACT_ADDRESS,
      gasUsed: '162100',
      timestamp: certs[1].createdAt,
      eventName: 'CertificateIssued',
      reference: 'CERT-002',
      batchId: 'BATCH-002',
      summary: 'Issued Organic & Single-Origin certificate CERT-002 for BATCH-002',
      args: { certificateId: 'CERT-002', batchId: 'BATCH-002', expiry: '2027-10-26', cid: certs[1].cid }
    },
    {
      txHash: batches[2].txHash,
      blockNumber: 28,
      from: batches[2].farmerWallet,
      to: CONTRACT_ADDRESS,
      gasUsed: '204390',
      timestamp: batches[2].createdAt,
      eventName: 'BatchRegistered',
      reference: 'BATCH-003',
      batchId: 'BATCH-003',
      summary: 'Registered Seiyun Oasis Khlas Harvest (80 kg · Standard)',
      args: { batchId: 'BATCH-003', category: 'Dates', quantity: '80 kg', assurance: 'Standard' }
    },
    {
      txHash: certs[2].txHash,
      blockNumber: 30,
      from: certs[2].issuedBy,
      to: CONTRACT_ADDRESS,
      gasUsed: '158400',
      timestamp: certs[2].createdAt,
      eventName: 'CertificateIssued',
      reference: 'CERT-003',
      batchId: 'BATCH-003',
      summary: 'Issued Food Safety & Oasis Origin certificate CERT-003 for BATCH-003',
      args: { certificateId: 'CERT-003', batchId: 'BATCH-003', expiry: '2027-10-30', cid: certs[2].cid }
    },
    {
      txHash: packages[4].checkpoints[2].txHash,
      blockNumber: 33,
      from: packages[4].retailerWallet,
      to: CONTRACT_ADDRESS,
      gasUsed: '106500',
      timestamp: packages[4].checkpoints[2].timestamp,
      eventName: 'PackageReceived',
      reference: 'PKG-005',
      batchId: 'BATCH-003',
      summary: 'Retail receipt confirmed for HAD-DATES-001',
      args: { packageId: 'PKG-005', seal: 'HAD-DATES-001', outlet: packages[4].outlet }
    },
    {
      txHash: batches[3].txHash,
      blockNumber: 35,
      from: batches[3].farmerWallet,
      to: CONTRACT_ADDRESS,
      gasUsed: '211780',
      timestamp: batches[3].createdAt,
      eventName: 'BatchRegistered',
      reference: 'BATCH-004',
      batchId: 'BATCH-004',
      summary: 'Registered Tarim Monsoon Sidr Reserve (25 L · Controlled · Awaiting Review)',
      args: { batchId: 'BATCH-004', category: 'Honey', quantity: '25 L', assurance: 'Controlled' }
    }
  ];

  return {
    blockHeight: 35,
    activeWallets: {
      admin: stakeholders[0].address,
      supplier: stakeholders[1].address,
      farmer: stakeholders[2].address,
      certifier: stakeholders[4].address,
      packager: stakeholders[5].address,
      transporter: stakeholders[6].address,
      retailer: stakeholders[7].address
    },
    stakeholders,
    inputs,
    batches,
    certs,
    packages,
    transactions,
    nextIds: { input: 4, batch: 5, cert: 4, package: 6 }
  };
}

let previewState = loadState();
let liveState = null;
let ledgerMode = 'preview'; // 'live' | 'preview'
let state = previewState;
const listeners = new Set();

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialState();
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.batches) || !Array.isArray(parsed.stakeholders)) {
      return createInitialState();
    }
    return parsed;
  } catch {
    return createInitialState();
  }
}

function notifyListeners() {
  listeners.forEach((fn) => fn(state));
}

function commitState() {
  if (ledgerMode === 'preview') {
    previewState = state;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(previewState));
    } catch {
      // Ignore storage quota issues; state stays active in memory
    }
  }
  notifyListeners();
}

export async function initLedgerConnection(requestedRegistry = '') {
  let forcePreview = false;
  if (typeof window !== 'undefined') {
    const modeParam = new URLSearchParams(window.location.search).get('mode');
    if (modeParam === 'preview' || modeParam === 'demo') forcePreview = true;
  }
  if (forcePreview) {
    ledgerMode = 'preview';
    state = previewState;
    notifyListeners();
    return getConnectionInfo();
  }

  const ok = await probeChainConnection(requestedRegistry);
  if (ok) {
    try {
      liveState = await hydrateLiveLedgerState();
      ledgerMode = 'live';
      state = liveState;
      notifyListeners();
      return getConnectionInfo();
    } catch {
      // Fall back gracefully if contract read fails during startup
    }
  }

  ledgerMode = 'preview';
  state = previewState;
  notifyListeners();
  return getConnectionInfo();
}

export async function refreshLiveLedger() {
  if (ledgerMode !== 'live') return state;
  liveState = await hydrateLiveLedgerState();
  state = liveState;
  notifyListeners();
  return state;
}

export async function selectLiveRegistry(address) {
  const ok = await probeChainConnection(address);
  if (!ok) {
    const info = getLiveRuntimeInfo();
    throw new Error(info.error || 'Selected registry could not be reached.');
  }
  liveState = await hydrateLiveLedgerState();
  ledgerMode = 'live';
  state = liveState;
  notifyListeners();
  return getConnectionInfo();
}

export async function connectLiveWallet() {
  const res = await connectLiveMetaMask();
  if (ledgerMode === 'live') {
    await refreshLiveLedger();
  }
  return res;
}

export async function switchLiveWallet() {
  const res = await switchLiveMetaMaskAccount();
  if (ledgerMode === 'live') {
    await refreshLiveLedger();
  }
  return res;
}

export async function setLedgerMode(nextMode) {
  if (nextMode === 'live') {
    const ok = await probeChainConnection(getLiveRuntimeInfo().address || '');
    if (!ok) {
      const info = getLiveRuntimeInfo();
      throw new Error(info.error || 'Local Hardhat node (127.0.0.1:8545) is not reachable.');
    }
    liveState = await hydrateLiveLedgerState();
    ledgerMode = 'live';
    state = liveState;
    notifyListeners();
  } else {
    ledgerMode = 'preview';
    state = previewState;
    notifyListeners();
  }
  return getConnectionInfo();
}

export function getConnectionInfo() {
  const rt = getLiveRuntimeInfo();
  return {
    mode: ledgerMode,
    isLive: ledgerMode === 'live',
    chainId: ledgerMode === 'live' ? rt.chainId : CHAIN_ID,
    address: ledgerMode === 'live' && rt.address ? rt.address : CONTRACT_ADDRESS,
    version: ledgerMode === 'live' ? rt.version : 5,
    readOnly: ledgerMode === 'live' ? rt.readOnly : false,
    rpcUrl: rt.rpcUrl,
    shared: rt.shared,
    configs: rt.configs,
    connectedAccount: rt.connectedAccount,
    connectedRoles: rt.connectedRoles,
    storageInfo: rt.storageInfo,
    error: rt.error
  };
}

export function subscribeLedger(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getLedgerState() {
  return state;
}

export function resetLedger() {
  if (ledgerMode === 'live') {
    return refreshLiveLedger();
  }
  localStorage.removeItem(STORAGE_KEY);
  previewState = createInitialState();
  state = previewState;
  commitState();
  return state;
}

const PREVIEW_SESSION_KEY = 'agrichain_preview_session_wallet';

function getStoredPreviewWallet() {
  try {
    return typeof sessionStorage !== 'undefined' ? (sessionStorage.getItem(PREVIEW_SESSION_KEY) || '') : '';
  } catch {
    return '';
  }
}

export function signInPreviewRole(address) {
  const clean = String(address || '').trim();
  const s = state.stakeholders.find((u) => u.address.toLowerCase() === clean.toLowerCase());
  if (!s || !s.active) {
    throw new Error('Select an active registered stakeholder account to sign in.');
  }
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(PREVIEW_SESSION_KEY, s.address);
    }
  } catch {
    // Ignore storage restriction
  }
  state.activeWallets[s.role] = s.address;
  commitState();
  return { address: s.address, roles: [s.role] };
}

export function signOutPreviewRole() {
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(PREVIEW_SESSION_KEY);
    }
  } catch {
    // Ignore
  }
  notifyListeners();
}

export function getSessionIdentity() {
  if (ledgerMode === 'live') {
    const rt = getLiveRuntimeInfo();
    const addr = rt.connectedAccount || '';
    const s = addr ? getStakeholderByAddress(addr) : null;
    return {
      isLive: true,
      authenticated: Boolean(addr),
      address: addr,
      roles: Array.isArray(rt.connectedRoles) ? rt.connectedRoles : [],
      stakeholder: s
    };
  }
  const addr = getStoredPreviewWallet();
  const s = addr ? getStakeholderByAddress(addr) : null;
  if (!s) {
    return { isLive: false, authenticated: false, address: '', roles: [], stakeholder: null };
  }
  return {
    isLive: false,
    authenticated: true,
    address: s.address,
    roles: s.active ? [s.role] : [],
    stakeholder: s
  };
}

export function hasRoleAccess(role) {
  const id = getSessionIdentity();
  return id.authenticated && id.roles.includes(role);
}

export function getActiveWallet(role) {
  const id = getSessionIdentity();
  if (id.authenticated && id.roles.includes(role)) {
    return id.address;
  }
  return '';
}

export function setActiveWallet(role, address) {
  if (ledgerMode === 'preview') {
    signInPreviewRole(address);
    return;
  }
  state.activeWallets[role] = address;
  commitState();
}

export function getStakeholderByAddress(address) {
  if (!address) return null;
  return state.stakeholders.find(
    (s) => s.address.toLowerCase() === String(address).toLowerCase()
  ) || null;
}

export function getStakeholdersByRole(role, onlyActive = false) {
  return state.stakeholders.filter(
    (s) => s.role === role && (!onlyActive || s.active)
  );
}

export function isWalletAuthorized(role, address) {
  const s = state.stakeholders.find(
    (u) => u.address.toLowerCase() === String(address || '').toLowerCase() && u.role === role
  );
  return Boolean(s && s.active);
}

function recordTx({ from, eventName, reference, batchId, summary, args }) {
  state.blockHeight += 1;
  const timestamp = new Date().toISOString();
  const txHash = pseudoHash(`${eventName}-${reference}-${state.blockHeight}-${timestamp}`);
  const tx = {
    txHash,
    blockNumber: state.blockHeight,
    from,
    to: CONTRACT_ADDRESS,
    gasUsed: String(105000 + Math.floor(Math.random() * 120000)),
    timestamp,
    eventName,
    reference,
    batchId: batchId || '',
    summary,
    args
  };
  state.transactions.push(tx);
  return tx;
}

export function getActiveCertificate(batchId) {
  const today = todayISO();
  return state.certs.find(
    (c) => c.batchId === batchId && c.status === 'Active' && c.expiry >= today
  ) || null;
}

export function getLatestCertificate(batchId) {
  const list = state.certs.filter((c) => c.batchId === batchId);
  return list[list.length - 1] || null;
}

export function getBatchPackages(batchId) {
  return state.packages.filter((p) => p.batchId === batchId);
}

export function getPackageCustodyLabel(pkg) {
  if (!pkg) return 'Unknown';
  if (pkg.cancelled) return 'Cancelled';
  if (pkg.onHold) return 'On Hold';
  return ['Ready for Pickup', 'In Transit', 'Delivered', 'Received by Retailer'][pkg.custody] || 'Ready';
}

export function isPackageValid(pkg) {
  if (!pkg || pkg.cancelled || pkg.onHold) return false;
  const batch = state.batches.find((b) => b.id === pkg.batchId);
  if (!batch || batch.packing?.onHold || batch.packing?.cancelled) return false;
  return Boolean(getActiveCertificate(batch.id));
}

export function findBySealOrBatch(query) {
  const clean = String(query || '').trim().toUpperCase();
  if (!clean) return { type: 'empty' };
  const pkg = state.packages.find((p) => p.seal.toUpperCase() === clean || p.id.toUpperCase() === clean);
  if (pkg) {
    const batch = state.batches.find((b) => b.id === pkg.batchId);
    return { type: 'package', pkg, batch };
  }
  const batch = state.batches.find((b) => b.id.toUpperCase() === clean);
  if (batch) {
    const pkgs = getBatchPackages(batch.id);
    return { type: 'batch', batch, packages: pkgs };
  }
  return { type: 'not-found', query: clean };
}

export function planMatchesPackages(batch) {
  if (!batch?.producerPlan?.length || !batch.packing?.packed) return true;
  const pkgs = getBatchPackages(batch.id);
  const expected = [];
  for (const group of batch.producerPlan) {
    const count = Number(group.count);
    const size = Number(group.size);
    for (let i = 0; i < count; i++) expected.push(size);
  }
  if (expected.length !== pkgs.length) return false;
  return expected.every((qty, i) => Math.abs(qty - Number(pkgs[i].quantity)) < 1e-6);
}

// --- Live Chain Error Formatting ---

const CUSTOM_ERROR_MESSAGES = {
  AlreadyRegistered: 'This wallet address is already registered on-chain.',
  SelfCertification: 'Producers cannot review or certify their own batches.',
  WrongAssignee: 'Your connected MetaMask wallet is not the assigned account for this step.',
  IncompleteReview: 'Confirm all compliance checks before approving.',
  NonCompliantInput: 'A linked agricultural input is not marked Compliant.',
  ReviewNotApproved: 'This batch must have an Approved inspection review first.',
  PackingIncomplete: 'Packager must seal the batch before issuing or releasing.',
  PackingLocked: 'This batch or package operation is locked or already completed.',
  FacilityReceiptRequired: 'Packager must confirm facility receipt before sealing.',
  DuplicateSeal: 'One of those seal codes is already registered on-chain.',
  InvalidSeal: 'Seals must be 1-64 uppercase letters, numbers, or hyphens.',
  InvalidReference: 'Metadata reference is missing or exceeds 200 bytes.',
  NotIndependent: 'Transporter, Retailer, and Packager must be independent wallets.',
  InvalidHarvest: 'Harvest date cannot be after the current blockchain block timestamp.',
  OnHold: 'This batch or package is currently on hold or cancelled.',
  InvalidQuantity: 'Entered quantity does not match the on-chain batch or package quantity.',
  PackageMismatch: 'Observed seal or quantity does not match the on-chain package record.',
  RecordNotFound: 'Referenced on-chain record was not found.',
  NotOwner: 'Only the producer who registered this batch can perform this action.',
  MissingAssignment: 'Transporter and Retailer must be assigned before collection.',
  InvalidCertificate: 'A valid active certificate is required for this step.',
  NotIssuer: 'Only the certifier who issued this certificate can revoke it.',
  AlreadyRevoked: 'This certificate has already been revoked.',
  InvalidExpiry: 'Certificate expiry timestamp must be in the future.',
  NotReviewAuthor: 'Only the certifier who submitted the approved review can issue this certificate.',
  WrongCustody: 'Package custody stage does not allow this action.',
  AccessControlUnauthorizedAccount: 'Switch MetaMask to an account holding the required supply-chain role.'
};

function formatContractError(err) {
  const decoded = extractReadableContractError(err);
  const raw = decoded?.message || err?.shortMessage || err?.reason || err?.message || 'Transaction failed.';
  for (const [key, msg] of Object.entries(CUSTOM_ERROR_MESSAGES)) {
    if (raw.includes(key)) return new Error(msg);
  }
  return new Error(raw);
}

// --- Write Actions (Enforcing AgriChainRegistry v5 Rules) ---

function requireAuthorized(role) {
  const wallet = getActiveWallet(role);
  if (!isWalletAuthorized(role, wallet)) {
    throw new Error(`Active wallet is not an active ${ROLE_META[role]?.label || role}. Switch to an active account or reactivate the role in Admin.`);
  }
  return wallet;
}

export async function registerStakeholder({ name, address, role }) {
  const cleanName = String(name || '').trim();
  const cleanAddr = String(address || '').trim();
  if (!cleanName) throw new Error('Enter the organization or stakeholder name.');
  if (!/^0x[a-fA-F0-9]{40}$/.test(cleanAddr)) {
    throw new Error('Enter a valid 42-character Ethereum address beginning with 0x.');
  }
  if (!ROLE_META[role] || role === 'admin') {
    throw new Error('Select a valid supply-chain role.');
  }
  if (state.stakeholders.some((s) => s.address.toLowerCase() === cleanAddr.toLowerCase())) {
    throw new Error('This wallet address is already registered in the directory.');
  }

  if (ledgerMode === 'live') {
    try {
      const roleHash = ethers.id(`${ROLE_META[role].key}_ROLE`);
      const profileCID = await saveMetadataRef({ name: cleanName, role });
      const tx = await executeLiveContractTx(
        'registerStakeholder',
        [cleanAddr, roleHash, profileCID],
        `Registered ${cleanName} as ${ROLE_META[role].label}`,
        profileCID
      );
      await refreshLiveLedger();
      return tx;
    } catch (err) {
      throw formatContractError(err);
    }
  }

  const actor = requireAuthorized('admin');
  const tx = recordTx({
    from: actor,
    eventName: 'StakeholderRegistered',
    reference: cleanAddr,
    summary: `Registered ${cleanName} as ${ROLE_META[role].label}`,
    args: { name: cleanName, wallet: cleanAddr, role: ROLE_META[role].key }
  });

  state.stakeholders.push({
    name: cleanName,
    address: cleanAddr,
    role,
    active: true,
    block: tx.blockNumber,
    txHash: tx.txHash,
    registeredAt: tx.timestamp
  });
  commitState();
  return tx;
}

export async function toggleStakeholderRole(address) {
  const target = getStakeholderByAddress(address);
  if (!target) throw new Error('Stakeholder not found.');
  if (target.role === 'admin') throw new Error('Primary administrator role cannot be deactivated from this view.');

  if (ledgerMode === 'live') {
    try {
      const roleHash = ethers.id(`${ROLE_META[target.role].key}_ROLE`);
      const method = target.active ? 'revokeRole' : 'grantRole';
      const tx = await executeLiveContractTx(
        method,
        [roleHash, target.address],
        `${target.active ? 'Deactivated' : 'Reactivated'} ${ROLE_META[target.role].label} access for ${target.name}`
      );
      await refreshLiveLedger();
      return tx;
    } catch (err) {
      throw formatContractError(err);
    }
  }

  const actor = requireAuthorized('admin');
  target.active = !target.active;
  const tx = recordTx({
    from: actor,
    eventName: target.active ? 'RoleReactivated' : 'RoleDeactivated',
    reference: target.address,
    summary: `${target.active ? 'Reactivated' : 'Deactivated'} ${ROLE_META[target.role].label} access for ${target.name}`,
    args: { wallet: target.address, role: ROLE_META[target.role].key, active: target.active }
  });
  commitState();
  return tx;
}

export async function recordInput({ type, product, qty, unit, date, farmerWallet, field, compliance, notes, evidenceName, evidenceFile }) {
  const cleanProduct = String(product || '').trim();
  const numQty = Number(qty);
  const numUnit = Number(unit);
  if (!type) throw new Error('Select an agricultural input type.');
  if (!cleanProduct) throw new Error('Enter the input product name.');
  if (!Number.isFinite(numQty) || numQty <= 0) throw new Error('Enter a valid positive quantity.');
  if (!date || date > todayISO()) throw new Error('Supply date is required and cannot be in the future.');
  if (!farmerWallet || !isWalletAuthorized('farmer', farmerWallet)) {
    throw new Error('Select an active recipient producer.');
  }
  if (!String(field || '').trim()) throw new Error('Enter the destination farm or apiary.');

  if (ledgerMode === 'live') {
    try {
      const uploaded = evidenceFile ? await uploadEvidenceFile(evidenceFile) : null;
      const complianceNum = compliance === 'Non-Compliant' ? 2 : compliance === 'Pending Inspection' ? 0 : 1;
      const metadataCID = await saveMetadataRef({
        type,
        product: cleanProduct,
        date,
        field: String(field).trim(),
        notes: String(notes || '').trim(),
        evidence: uploaded ? { name: uploaded.name, cid: uploaded.cid } : (evidenceName ? { name: evidenceName } : undefined)
      });
      const expectedId = formatChainId('INP', state.nextIds?.input || state.inputs.length + 1);
      const tx = await executeLiveContractTx(
        'recordInput',
        [farmerWallet, toChainQty(numQty, numUnit), numUnit, complianceNum, metadataCID],
        `Recorded ${expectedId}: ${cleanProduct} (${formatQuantity(numQty, numUnit)})`,
        metadataCID
      );
      await refreshLiveLedger();
      return { id: expectedId, tx };
    } catch (err) {
      throw formatContractError(err);
    }
  }

  const actor = requireAuthorized('supplier');
  const id = `INP-${String(state.nextIds.input++).padStart(3, '0')}`;
  const cid = pseudoCid(`${id}-${cleanProduct}-${Date.now()}`);
  const tx = recordTx({
    from: actor,
    eventName: 'InputRecorded',
    reference: id,
    summary: `Recorded ${id}: ${cleanProduct} (${formatQuantity(numQty, numUnit)})`,
    args: { inputId: id, type, product: cleanProduct, farmer: farmerWallet, cid }
  });

  state.inputs.push({
    id,
    type,
    product: cleanProduct,
    qty: numQty,
    unit: numUnit,
    date,
    compliance: compliance || 'Compliant',
    supplierWallet: actor,
    farmerWallet,
    field: String(field).trim(),
    cid,
    evidenceName: evidenceName || 'supplier-declaration.txt',
    notes: String(notes || '').trim(),
    block: tx.blockNumber,
    txHash: tx.txHash,
    createdAt: tx.timestamp
  });
  commitState();
  return { id, tx };
}

export async function registerBatch({
  category,
  name,
  variety,
  quantity,
  unit,
  harvest,
  location,
  gi,
  details,
  inputIds,
  noExternalInputs,
  noExternalReason,
  assurance,
  certifierWallet,
  producerPlan,
  photoDataUrl,
  photoFile
}) {
  const numQty = Number(quantity);
  const numUnit = Number(unit);
  const numAssurance = Number(assurance);

  if (!['Coffee', 'Honey', 'Dates'].includes(category)) throw new Error('Choose Coffee, Honey, or Dates.');
  if (!String(name || '').trim()) throw new Error('Enter a batch name.');
  if (!String(variety || '').trim()) throw new Error('Enter the variety or cultivar.');
  if (!Number.isFinite(numQty) || numQty <= 0) throw new Error('Enter a valid positive batch quantity.');
  if (numUnit === 1 && category !== 'Honey') throw new Error('Litres (L) may only be used for honey batches.');
  if (!harvest || harvest > todayISO()) throw new Error('Production date cannot be in the future.');
  if (!String(location || '').trim()) throw new Error('Enter the origin location.');
  if (!String(details || '').trim()) throw new Error('Describe the harvested goods.');
  if (!noExternalInputs && (!inputIds || !inputIds.length)) {
    throw new Error('Link at least one supplier input, or confirm "No external inputs used" with an explanation.');
  }
  if (noExternalInputs && !String(noExternalReason || '').trim()) {
    throw new Error('Explain why no external inputs were used for this harvest.');
  }
  if (!certifierWallet || !isWalletAuthorized('certifier', certifierWallet)) {
    throw new Error('Select an active certifier for this batch.');
  }
  if (!Array.isArray(producerPlan) || !producerPlan.length) {
    throw new Error('Add at least one row to the packaging plan.');
  }

  let planSum = 0;
  for (const row of producerPlan) {
    const size = Number(row.size);
    const count = Number(row.count);
    if (!Number.isFinite(size) || size <= 0 || !Number.isInteger(count) || count <= 0) {
      throw new Error('Each packaging plan row must have a positive package size and whole package count.');
    }
    planSum += size * count;
  }
  if (Math.abs(planSum - numQty) > 1e-6) {
    throw new Error(`Packaging plan total (${planSum}) must equal batch quantity (${numQty}).`);
  }

  if (ledgerMode === 'live') {
    try {
      const catIndex = ['Coffee', 'Honey', 'Dates'].indexOf(category);
      const qtyScaled = toChainQty(numQty, numUnit);
      const chainNow = await getChainTimestamp();
      const parsedHarvest = Math.floor(new Date(`${harvest}T08:00:00Z`).getTime() / 1000);
      const harvestTime = BigInt(Math.max(1, Math.min(parsedHarvest, chainNow)));
      const numericInputIds = noExternalInputs ? [] : inputIds.map((id) => numericChainId(id, 'INP'));

      const uploadedPhoto = photoFile ? await uploadEvidenceFile(photoFile) : null;
      const photoRef = uploadedPhoto
        ? `/api/storage/document/${uploadedPhoto.cid}`
        : (photoDataUrl && photoDataUrl.length < 3500 ? photoDataUrl : '');

      const cleanPlan = producerPlan.map((r) => ({ kind: r.kind, size: Number(r.size), count: Number(r.count) }));
      const metadataCID = await saveMetadataRef({
        name: name.trim(),
        variety: variety.trim(),
        location: location.trim(),
        gi: String(gi || '').trim() || 'Hadramout Region',
        productDetails: details.trim(),
        assignedCertifier: certifierWallet,
        producerPlan: cleanPlan,
        photoRef
      });
      const productionEvidenceCID = await saveMetadataRef({
        notes: details.trim(),
        inputReason: noExternalInputs ? String(noExternalReason || '').trim() : ''
      });

      const nextNum = state.nextIds?.batch || state.batches.length + 1;
      const expectedId = formatChainId('BATCH', nextNum);

      const tx = await executeLiveContractTx(
        'registerProductBatch',
        [catIndex, numUnit, qtyScaled, harvestTime, numericInputIds, numAssurance, metadataCID, productionEvidenceCID],
        `Registered ${expectedId}: ${name.trim()} (${formatQuantity(numQty, numUnit)} \u00b7 ${numAssurance === 1 ? 'Controlled' : 'Standard'})`,
        metadataCID
      );

      // Sign & store off-chain canonical producer packaging plan if endpoint is running
      try {
        const planGroups = cleanPlan.map((g) => ({
          kind: g.kind === 'Pouch' ? 'Bag' : g.kind === 'Carton' ? 'Box' : g.kind,
          size: toChainQty(g.size, numUnit).toString(),
          count: g.count
        }));
        await signAndSaveProducerPlan({
          batchNumericId: nextNum,
          quantityScaled: qtyScaled.toString(),
          unit: numUnit,
          groups: planGroups,
          account: tx.from
        });
      } catch {
        // MetadataCID already records producerPlan if local plan API or signature was skipped
      }

      await refreshLiveLedger();
      return { id: expectedId, tx };
    } catch (err) {
      throw formatContractError(err);
    }
  }

  const actor = requireAuthorized('farmer');
  const numericId = state.nextIds.batch++;
  const id = `BATCH-${String(numericId).padStart(3, '0')}`;
  const packager = state.stakeholders.find((s) => s.role === 'packager' && s.active);
  const packagerWallet = numAssurance === 1 ? (packager?.address || '') : actor;

  const tx = recordTx({
    from: actor,
    eventName: 'BatchRegistered',
    reference: id,
    batchId: id,
    summary: `Registered ${id}: ${name.trim()} (${formatQuantity(numQty, numUnit)} \u00b7 ${numAssurance === 1 ? 'Controlled' : 'Standard'})`,
    args: { batchId: id, category, quantity: formatQuantity(numQty, numUnit), assurance: numAssurance === 1 ? 'Controlled' : 'Standard' }
  });

  state.batches.push({
    id,
    numericId,
    category,
    name: name.trim(),
    variety: variety.trim(),
    quantity: numQty,
    unit: numUnit,
    harvest,
    location: location.trim(),
    gi: String(gi || '').trim() || 'Hadramout Region',
    details: details.trim(),
    inputIds: noExternalInputs ? [] : [...inputIds],
    noExternalInputs: Boolean(noExternalInputs),
    noExternalReason: String(noExternalReason || '').trim(),
    assurance: numAssurance,
    farmerWallet: actor,
    certifierWallet,
    packagerWallet,
    producerPlan: producerPlan.map((r) => ({ kind: r.kind, size: Number(r.size), count: Number(r.count) })),
    review: { status: 'Pending', notes: '', reviewedAt: '', certifierWallet: '' },
    packing: {
      received: numAssurance === 0,
      receivedQty: numAssurance === 0 ? numQty : 0,
      receivedAt: '',
      packed: false,
      packedAt: '',
      packingNotes: '',
      released: false,
      releasedAt: '',
      onHold: false,
      cancelled: false
    },
    photoDataUrl: photoDataUrl || '',
    block: tx.blockNumber,
    txHash: tx.txHash,
    createdAt: tx.timestamp
  });
  commitState();
  return { id, tx };
}

export async function submitBatchReview({ batchId, decision, notes, packagerWallet }) {
  const batch = state.batches.find((b) => b.id === batchId);
  if (!batch) throw new Error('Batch not found.');
  if (!['Approved', 'Changes requested'].includes(decision)) {
    throw new Error('Choose Approved or Changes requested.');
  }
  if (!String(notes || '').trim()) {
    throw new Error('Enter inspection notes.');
  }

  if (ledgerMode === 'live') {
    try {
      const batchNum = numericChainId(batch.id, 'BATCH');
      if (batch.assurance === 1 && (!batch.certifierAssignedOnChain || (packagerWallet && packagerWallet.toLowerCase() !== batch.packagerWallet.toLowerCase()))) {
        const chosenPackager = packagerWallet || batch.packagerWallet || state.stakeholders.find((s) => s.role === 'packager' && s.active)?.address;
        if (!chosenPackager) throw new Error('Select an active Packager for this Controlled batch.');
        await executeLiveContractTx(
          'assignPackager',
          [batchNum, chosenPackager],
          `Assigned packager for ${batch.id}`
        );
      }

      const assessmentCID = await saveMetadataRef({ notes: notes.trim(), decision });
      const decisionNum = decision === 'Approved' ? 1 : 0;
      const checked = decision === 'Approved';
      const tx = await executeLiveContractTx(
        'reviewProductBatch',
        [batchNum, decisionNum, checked, checked, checked, assessmentCID],
        `${decision} inspection for ${batch.id}`,
        assessmentCID
      );
      await refreshLiveLedger();
      return tx;
    } catch (err) {
      throw formatContractError(err);
    }
  }

  const actor = requireAuthorized('certifier');
  if (batch.certifierWallet.toLowerCase() !== actor.toLowerCase()) {
    throw new Error('This batch is assigned to a different certifier.');
  }
  if (batch.farmerWallet.toLowerCase() === actor.toLowerCase()) {
    throw new Error('A certifier cannot review their own batch.');
  }

  const tx = recordTx({
    from: actor,
    eventName: 'BatchReviewed',
    reference: batch.id,
    batchId: batch.id,
    summary: `${decision} inspection for ${batch.id}`,
    args: { batchId: batch.id, decision, notes: notes.trim() }
  });

  if (batch.assurance === 1 && packagerWallet) {
    batch.packagerWallet = packagerWallet;
  }
  batch.review = {
    status: decision,
    notes: notes.trim(),
    reviewedAt: tx.timestamp,
    certifierWallet: actor
  };
  commitState();
  return tx;
}

export async function receiveBatchAtFacility({ batchId, receivedQty }) {
  const batch = state.batches.find((b) => b.id === batchId);
  if (!batch) throw new Error('Batch not found.');
  if (batch.assurance !== 1) throw new Error('Only Controlled batches require packhouse receipt.');
  if (batch.review.status !== 'Approved') throw new Error('Batch must pass Certifier inspection before facility receipt.');
  if (batch.packing.received) throw new Error('This batch has already been received at the facility.');
  if (Math.abs(Number(receivedQty) - Number(batch.quantity)) > 1e-6) {
    throw new Error(`Received quantity must equal ${formatQuantity(batch.quantity, batch.unit)}. Report a discrepancy if goods differ.`);
  }

  if (ledgerMode === 'live') {
    try {
      const batchNum = numericChainId(batch.id, 'BATCH');
      const facilityCID = await saveMetadataRef({ notes: `Facility receipt confirmed for ${batch.id}` });
      const tx = await executeLiveContractTx(
        'receiveForPacking',
        [batchNum, toChainQty(receivedQty, batch.unit), facilityCID],
        `Packhouse confirmed receipt of ${batch.id} (${formatQuantity(receivedQty, batch.unit)})`,
        facilityCID
      );
      await refreshLiveLedger();
      return tx;
    } catch (err) {
      throw formatContractError(err);
    }
  }

  const actor = requireAuthorized('packager');
  const tx = recordTx({
    from: actor,
    eventName: 'FacilityReceiptRecorded',
    reference: batch.id,
    batchId: batch.id,
    summary: `Packhouse confirmed receipt of ${batch.id} (${formatQuantity(receivedQty, batch.unit)})`,
    args: { batchId: batch.id, packager: actor, receivedQty: formatQuantity(receivedQty, batch.unit) }
  });

  batch.packing.received = true;
  batch.packing.receivedQty = Number(receivedQty);
  batch.packing.receivedAt = tx.timestamp;
  batch.packagerWallet = actor;
  commitState();
  return tx;
}

export async function sealPackagesForBatch({ batchId, rows, notes, custodyConfirmed }) {
  const batch = state.batches.find((b) => b.id === batchId);
  if (!batch) throw new Error('Batch not found.');
  const version = getConnectionInfo().version || 5;
  if (batch.assurance === 1) {
    if (batch.review.status !== 'Approved') throw new Error('Certifier approval is required before sealing.');
    if (!batch.packing.received) throw new Error('Confirm facility receipt before sealing packages.');
    if (version <= 3 && !getActiveCertificate(batch.id)) {
      throw new Error('On V3 registries, the Certifier must issue the certificate before Controlled sealing.');
    }
  } else {
    if (!getActiveCertificate(batch.id)) throw new Error('Standard batches require an active certificate before packaging.');
  }
  if (batch.packing.packed) throw new Error('Packages have already been sealed for this batch.');
  if (!String(notes || '').trim()) throw new Error('Enter packaging and seal notes.');
  if (batch.assurance === 1 && !custodyConfirmed) {
    throw new Error('Confirm controlled physical custody before sealing.');
  }
  if (!Array.isArray(rows) || !rows.length) throw new Error('Add at least one package row.');

  const seenSeals = new Set();
  let sum = 0;
  for (const row of rows) {
    const qty = Number(row.quantity);
    const seal = String(row.seal || '').trim().toUpperCase();
    if (!Number.isFinite(qty) || qty <= 0) throw new Error('Each package must have a positive quantity.');
    if (!/^[A-Z0-9-]{3,64}$/.test(seal)) {
      throw new Error(`Invalid seal "${seal || '(empty)'}". Use 3-64 letters, numbers, or hyphens.`);
    }
    if (seenSeals.has(seal)) throw new Error(`Duplicate seal "${seal}" in this batch.`);
    if (state.packages.some((p) => p.seal.toUpperCase() === seal)) {
      throw new Error(`Seal "${seal}" is already registered on-chain.`);
    }
    seenSeals.add(seal);
    sum += qty;
  }

  if (Math.abs(sum - Number(batch.quantity)) > 1e-6) {
    throw new Error(`Package quantities total ${sum}, which must equal batch quantity ${batch.quantity}.`);
  }

  if (ledgerMode === 'live') {
    try {
      const batchNum = numericChainId(batch.id, 'BATCH');
      const quantities = rows.map((r) => toChainQty(r.quantity, batch.unit));
      const seals = rows.map((r) => r.seal.trim().toUpperCase());
      const evidenceCID = await saveMetadataRef({ notes: notes.trim() });
      const tx = await executeLiveContractTx(
        'sealBatch',
        [batchNum, quantities, seals, evidenceCID],
        `Sealed ${rows.length} package(s) for ${batch.id}`,
        evidenceCID
      );
      await refreshLiveLedger();
      return tx;
    } catch (err) {
      throw formatContractError(err);
    }
  }

  const requiredRole = batch.assurance === 1 ? 'packager' : 'farmer';
  const actor = requireAuthorized(requiredRole);
  if (batch.assurance === 0 && batch.farmerWallet.toLowerCase() !== actor.toLowerCase()) {
    throw new Error('Only the owning producer can seal a Standard batch.');
  }

  const tx = recordTx({
    from: actor,
    eventName: 'PackagesSealed',
    reference: batch.id,
    batchId: batch.id,
    summary: `Sealed ${rows.length} package(s) for ${batch.id}`,
    args: { batchId: batch.id, count: rows.length, seals: rows.map((r) => r.seal.toUpperCase()) }
  });

  for (const row of rows) {
    const pid = `PKG-${String(state.nextIds.package++).padStart(3, '0')}`;
    state.packages.push({
      id: pid,
      batchId: batch.id,
      seal: row.seal.trim().toUpperCase(),
      quantity: Number(row.quantity),
      custody: 0,
      transporterWallet: '',
      retailerWallet: '',
      outlet: '',
      onHold: false,
      cancelled: false,
      issueNotes: '',
      resolutionNotes: '',
      checkpoints: []
    });
  }

  batch.packing.packed = true;
  batch.packing.packedAt = tx.timestamp;
  batch.packing.packingNotes = notes.trim();
  if (batch.assurance === 0) {
    batch.packing.released = true;
    batch.packing.releasedAt = tx.timestamp;
  }
  commitState();
  return tx;
}

export async function issueCertificate({ batchId, certType, body, expiry, notes, evidenceName, evidenceFile }) {
  const batch = state.batches.find((b) => b.id === batchId);
  if (!batch) throw new Error('Batch not found.');
  const version = getConnectionInfo().version || 5;
  if (batch.review.status !== 'Approved') {
    throw new Error('Approve the compliance inspection before issuing a certificate.');
  }
  if (version >= 4 && batch.assurance === 1 && !batch.packing.packed) {
    throw new Error('For Controlled assurance, the packager must seal the batch before the final certificate is issued.');
  }
  if (!planMatchesPackages(batch)) {
    throw new Error('Recorded package quantities do not match the producer packaging plan.');
  }
  if (!certType || !String(body || '').trim()) throw new Error('Enter certificate type and issuing body.');
  if (!expiry || expiry <= todayISO()) throw new Error('Certificate expiry must be a future date.');

  if (ledgerMode === 'live') {
    try {
      const batchNum = numericChainId(batch.id, 'BATCH');
      const reviewId = BigInt(batch.review?.numericId || 1);
      const certEnum = certType.includes('Organic')
        ? 0
        : certType.includes('Geographical') || certType.includes('Origin')
          ? 2
          : 1;
      const uploaded = evidenceFile ? await uploadEvidenceFile(evidenceFile) : null;
      const evidenceCID = await saveMetadataRef({
        certType,
        body: body.trim(),
        notes: String(notes || '').trim(),
        evidence: uploaded ? { name: uploaded.name, cid: uploaded.cid } : { name: evidenceName || 'certificate-evidence.pdf' }
      });
      const expiresAt = BigInt(Math.floor(new Date(`${expiry}T23:59:59Z`).getTime() / 1000));
      const expectedId = formatChainId('CERT', state.nextIds?.cert || state.certs.length + 1);

      const tx = await executeLiveContractTx(
        'issueCertificate',
        [batchNum, reviewId, certEnum, evidenceCID, expiresAt],
        `Issued ${expectedId} (${certType}) for ${batch.id}`,
        evidenceCID
      );
      await refreshLiveLedger();
      return { id: expectedId, tx };
    } catch (err) {
      throw formatContractError(err);
    }
  }

  const actor = requireAuthorized('certifier');
  if (batch.certifierWallet.toLowerCase() !== actor.toLowerCase()) {
    throw new Error('This batch is assigned to another certifier.');
  }

  const id = `CERT-${String(state.nextIds.cert++).padStart(3, '0')}`;
  const cid = pseudoCid(`${id}-${batch.id}-${Date.now()}`);
  const tx = recordTx({
    from: actor,
    eventName: 'CertificateIssued',
    reference: id,
    batchId: batch.id,
    summary: `Issued ${id} (${certType}) for ${batch.id}`,
    args: { certificateId: id, batchId: batch.id, certType, expiry, cid }
  });

  state.certs.forEach((c) => {
    if (c.batchId === batch.id && c.status === 'Active') c.status = 'Superseded';
  });

  state.certs.push({
    id,
    batchId: batch.id,
    certType,
    body: body.trim(),
    expiry,
    status: 'Active',
    cid,
    evidenceName: evidenceName || 'certificate-evidence.pdf',
    notes: String(notes || '').trim(),
    issuedBy: actor,
    block: tx.blockNumber,
    txHash: tx.txHash,
    createdAt: tx.timestamp
  });
  commitState();
  return { id, tx };
}

export async function revokeCertificate(certId) {
  const cert = state.certs.find((c) => c.id === certId);
  if (!cert) throw new Error('Certificate not found.');
  if (cert.status !== 'Active') throw new Error('Only active certificates can be revoked.');

  if (ledgerMode === 'live') {
    try {
      const certNum = numericChainId(cert.id, 'CERT');
      const reasonCID = await saveMetadataRef({ notes: `Revoked by issuing certifier (${cert.id})` });
      const tx = await executeLiveContractTx(
        'revokeCertificate',
        [certNum, reasonCID],
        `Revoked certificate ${cert.id} for ${cert.batchId}`,
        reasonCID
      );
      await refreshLiveLedger();
      return tx;
    } catch (err) {
      throw formatContractError(err);
    }
  }

  const actor = requireAuthorized('certifier');
  cert.status = 'Revoked';
  const tx = recordTx({
    from: actor,
    eventName: 'CertificateRevoked',
    reference: cert.id,
    batchId: cert.batchId,
    summary: `Revoked certificate ${cert.id} for ${cert.batchId}`,
    args: { certificateId: cert.id, batchId: cert.batchId }
  });
  commitState();
  return tx;
}

export async function releasePackedBatch(batchId) {
  const batch = state.batches.find((b) => b.id === batchId);
  if (!batch) throw new Error('Batch not found.');
  if (!batch.packing.packed) throw new Error('Batch must be sealed before release.');
  if (!getActiveCertificate(batch.id)) throw new Error('An active certificate is required before releasing sealed goods.');
  if (batch.packing.released) throw new Error('This batch has already been released.');

  if (ledgerMode === 'live') {
    try {
      const batchNum = numericChainId(batch.id, 'BATCH');
      const tx = await executeLiveContractTx(
        'releasePacking',
        [batchNum],
        `Released sealed packages of ${batch.id} for transport pickup`
      );
      await refreshLiveLedger();
      return tx;
    } catch (err) {
      throw formatContractError(err);
    }
  }

  const actor = requireAuthorized('packager');
  batch.packing.released = true;
  batch.packing.releasedAt = new Date().toISOString();
  const tx = recordTx({
    from: actor,
    eventName: 'BatchReleased',
    reference: batch.id,
    batchId: batch.id,
    summary: `Released sealed packages of ${batch.id} for transport pickup`,
    args: { batchId: batch.id, packager: actor }
  });
  commitState();
  return tx;
}

export async function assignPackageLogistics({ packageId, transporterWallet, retailerWallet }) {
  const pkg = state.packages.find((p) => p.id === packageId);
  if (!pkg) throw new Error('Package not found.');
  const batch = state.batches.find((b) => b.id === pkg.batchId);
  if (pkg.custody !== 0) throw new Error('Logistics can only be assigned before transporter collection.');
  if (!isWalletAuthorized('transporter', transporterWallet)) throw new Error('Select an active transporter.');
  if (!isWalletAuthorized('retailer', retailerWallet)) throw new Error('Select an active retailer.');
  if (transporterWallet.toLowerCase() === retailerWallet.toLowerCase()) {
    throw new Error('Transporter and Retailer must be independent accounts.');
  }
  if (
    batch?.packagerWallet &&
    (transporterWallet.toLowerCase() === batch.packagerWallet.toLowerCase() ||
      retailerWallet.toLowerCase() === batch.packagerWallet.toLowerCase())
  ) {
    throw new Error('Transporter and Retailer must be independent from the Packager.');
  }

  if (ledgerMode === 'live') {
    try {
      const pkgNum = numericChainId(pkg.id, 'PKG');
      const tx = await executeLiveContractTx(
        'assignPackage',
        [pkgNum, transporterWallet, retailerWallet],
        `Assigned ${pkg.seal} to transporter and retailer`
      );
      await refreshLiveLedger();
      return tx;
    } catch (err) {
      throw formatContractError(err);
    }
  }

  const actor = requireAuthorized('farmer');
  if (!batch || batch.farmerWallet.toLowerCase() !== actor.toLowerCase()) {
    throw new Error('Only the batch producer can assign logistics.');
  }

  pkg.transporterWallet = transporterWallet;
  pkg.retailerWallet = retailerWallet;
  const tx = recordTx({
    from: actor,
    eventName: 'PackageAssigned',
    reference: pkg.id,
    batchId: pkg.batchId,
    summary: `Assigned ${pkg.seal} to transporter and retailer`,
    args: { packageId: pkg.id, seal: pkg.seal, transporter: transporterWallet, retailer: retailerWallet }
  });
  commitState();
  return tx;
}

export async function recordTransportAction({ packageId, action, observedSeal, observedQty, checked, location, temperature, humidity }) {
  const pkg = state.packages.find((p) => p.id === packageId);
  if (!pkg) throw new Error('Package not found.');
  if (pkg.onHold || pkg.cancelled) throw new Error('This package is currently on hold or cancelled.');

  const batch = state.batches.find((b) => b.id === pkg.batchId);
  if (!batch?.packing?.released) throw new Error('Packhouse has not released this batch yet.');
  if (!String(location || '').trim()) throw new Error('Enter the current hub or city location.');

  const temp = Number(temperature);
  const hum = Number(humidity);
  if (!Number.isFinite(temp) || temp < -50 || temp > 80) throw new Error('Enter temperature between -50 and 80 \u00b0C.');
  if (!Number.isFinite(hum) || hum < 0 || hum > 100) throw new Error('Enter humidity between 0 and 100%.');

  if (action === 'Collected') {
    if (pkg.custody !== 0) throw new Error('Package has already been collected.');
    if (!getActiveCertificate(batch.id)) throw new Error('Batch certificate is not valid.');
    if (!checked) throw new Error('Check the physical package confirmation box before accepting.');
    const sealClean = String(observedSeal || '').trim().toUpperCase();
    if (sealClean !== pkg.seal) {
      throw new Error('Observed seal does not match the registered seal. Use Report Discrepancy instead of accepting.');
    }
    if (Math.abs(Number(observedQty) - Number(pkg.quantity)) > 1e-6) {
      throw new Error('Observed quantity differs from registered package quantity. Use Report Discrepancy.');
    }
  } else if (action === 'In Transit') {
    if (pkg.custody !== 1) throw new Error('Package must be collected before recording a transit checkpoint.');
  } else if (action === 'Delivered') {
    if (pkg.custody !== 1) throw new Error('Package must be in transit before confirming delivery.');
  } else {
    throw new Error('Select a valid transport action.');
  }

  if (ledgerMode === 'live') {
    try {
      const pkgNum = numericChainId(pkg.id, 'PKG');
      const locationCID = await saveMetadataRef({ location: location.trim(), action });
      const conditions = [Math.round(temp * 100), Math.round(hum * 100)];
      let tx;
      if (action === 'Collected') {
        tx = await executeLiveContractTx(
          'collectPackage',
          [pkgNum, String(observedSeal || '').trim().toUpperCase(), toChainQty(observedQty, batch.unit), conditions, locationCID],
          `Collected ${pkg.seal} at ${location.trim()} (${temp}\u00b0C, ${hum}%)`,
          locationCID
        );
      } else if (action === 'In Transit') {
        tx = await executeLiveContractTx(
          'checkpointPackage',
          [pkgNum, conditions, locationCID],
          `Transit checkpoint for ${pkg.seal} at ${location.trim()} (${temp}\u00b0C, ${hum}%)`,
          locationCID
        );
      } else {
        tx = await executeLiveContractTx(
          'deliverPackage',
          [pkgNum, conditions, locationCID],
          `Delivered ${pkg.seal} at ${location.trim()} (${temp}\u00b0C, ${hum}%)`,
          locationCID
        );
      }
      await refreshLiveLedger();
      return tx;
    } catch (err) {
      throw formatContractError(err);
    }
  }

  const actor = requireAuthorized('transporter');
  if (pkg.transporterWallet.toLowerCase() !== actor.toLowerCase()) {
    throw new Error('This package is assigned to another transporter.');
  }

  if (action === 'Collected') pkg.custody = 1;
  else if (action === 'Delivered') pkg.custody = 2;

  const tx = recordTx({
    from: actor,
    eventName: 'PackageCheckpoint',
    reference: pkg.id,
    batchId: pkg.batchId,
    summary: `${action} ${pkg.seal} at ${location.trim()} (${temp}\u00b0C, ${hum}%)`,
    args: { packageId: pkg.id, seal: pkg.seal, action, location: location.trim(), temperatureC: temp, humidityPct: hum }
  });

  pkg.checkpoints.push({
    action,
    location: location.trim(),
    temperature: temp,
    humidity: hum,
    timestamp: tx.timestamp,
    txHash: tx.txHash,
    block: tx.blockNumber
  });
  commitState();
  return tx;
}

export async function confirmRetailReceipt({ packageId, observedSeal, observedQty, checked, outlet }) {
  const pkg = state.packages.find((p) => p.id === packageId);
  if (!pkg) throw new Error('Package not found.');
  const batch = state.batches.find((b) => b.id === pkg.batchId);
  if (pkg.onHold || pkg.cancelled) throw new Error('This package is on hold or cancelled.');
  if (pkg.custody !== 2) throw new Error('Transporter must mark the package Delivered before retail receipt.');
  if (!checked) throw new Error('Confirm physical inspection of the package.');
  if (String(observedSeal || '').trim().toUpperCase() !== pkg.seal) {
    throw new Error('Observed seal does not match the registered seal. Use Report Discrepancy.');
  }
  if (Math.abs(Number(observedQty) - Number(pkg.quantity)) > 1e-6) {
    throw new Error('Observed quantity does not match expected quantity. Use Report Discrepancy.');
  }
  if (!String(outlet || '').trim()) throw new Error('Enter the retail outlet name and location.');

  if (ledgerMode === 'live') {
    try {
      const pkgNum = numericChainId(pkg.id, 'PKG');
      const outletCID = await saveMetadataRef({ outlet: outlet.trim() });
      const tx = await executeLiveContractTx(
        'receivePackage',
        [pkgNum, String(observedSeal || '').trim().toUpperCase(), toChainQty(observedQty, batch?.unit ?? 0), outletCID],
        `Retail receipt confirmed for ${pkg.seal} at ${outlet.trim()}`,
        outletCID
      );
      await refreshLiveLedger();
      return tx;
    } catch (err) {
      throw formatContractError(err);
    }
  }

  const actor = requireAuthorized('retailer');
  if (pkg.retailerWallet.toLowerCase() !== actor.toLowerCase()) {
    throw new Error('This package is assigned to another retailer.');
  }

  pkg.custody = 3;
  pkg.outlet = outlet.trim();

  const tx = recordTx({
    from: actor,
    eventName: 'PackageReceived',
    reference: pkg.id,
    batchId: pkg.batchId,
    summary: `Retail receipt confirmed for ${pkg.seal} at ${outlet.trim()}`,
    args: { packageId: pkg.id, seal: pkg.seal, outlet: outlet.trim() }
  });

  pkg.checkpoints.push({
    action: 'Received',
    location: outlet.trim(),
    temperature: null,
    humidity: null,
    timestamp: tx.timestamp,
    txHash: tx.txHash,
    block: tx.blockNumber
  });
  commitState();
  return tx;
}

export async function reportPackageDiscrepancy({ packageId, role, reason }) {
  const pkg = state.packages.find((p) => p.id === packageId);
  if (!pkg) throw new Error('Package not found.');
  if (pkg.cancelled) throw new Error('Cancelled packages cannot be placed on hold.');
  if (!String(reason || '').trim()) throw new Error('Describe the discrepancy before submitting.');

  if (ledgerMode === 'live') {
    try {
      const pkgNum = numericChainId(pkg.id, 'PKG');
      const evidenceCID = await saveMetadataRef({ notes: reason.trim() });
      const tx = await executeLiveContractTx(
        'reportPackageIssue',
        [pkgNum, evidenceCID],
        `Discrepancy reported on ${pkg.seal}: package placed on hold`,
        evidenceCID
      );
      await refreshLiveLedger();
      return tx;
    } catch (err) {
      throw formatContractError(err);
    }
  }

  const actor = requireAuthorized(role);
  pkg.onHold = true;
  pkg.issueNotes = reason.trim();

  const tx = recordTx({
    from: actor,
    eventName: 'PackageHeld',
    reference: pkg.id,
    batchId: pkg.batchId,
    summary: `Discrepancy reported on ${pkg.seal}: package placed on hold`,
    args: { packageId: pkg.id, seal: pkg.seal, reporter: actor, reason: reason.trim() }
  });
  commitState();
  return tx;
}

export async function resolvePackageHold({ packageId, cancelPackage, notes }) {
  const pkg = state.packages.find((p) => p.id === packageId);
  if (!pkg) throw new Error('Package not found.');
  if (!pkg.onHold || pkg.cancelled) throw new Error('This package is not currently on hold.');
  if (!String(notes || '').trim()) throw new Error('Enter resolution notes.');

  if (ledgerMode === 'live') {
    try {
      const pkgNum = numericChainId(pkg.id, 'PKG');
      const evidenceCID = await saveMetadataRef({ notes: notes.trim() });
      const tx = await executeLiveContractTx(
        'resolvePackageIssue',
        [pkgNum, Boolean(cancelPackage), evidenceCID],
        `${cancelPackage ? 'Cancelled' : 'Cleared hold on'} ${pkg.seal}`,
        evidenceCID
      );
      await refreshLiveLedger();
      return tx;
    } catch (err) {
      throw formatContractError(err);
    }
  }

  const actor = requireAuthorized('certifier');
  pkg.onHold = false;
  pkg.cancelled = Boolean(cancelPackage);
  pkg.resolutionNotes = notes.trim();

  const tx = recordTx({
    from: actor,
    eventName: 'PackageResolved',
    reference: pkg.id,
    batchId: pkg.batchId,
    summary: `${cancelPackage ? 'Cancelled' : 'Cleared hold on'} ${pkg.seal}`,
    args: { packageId: pkg.id, seal: pkg.seal, cancelled: Boolean(cancelPackage), notes: notes.trim() }
  });
  commitState();
  return tx;
}
