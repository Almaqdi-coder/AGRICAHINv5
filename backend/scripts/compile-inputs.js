import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import solc from 'solc';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const name = 'contracts/AgriChainRegistryV5.sol';
if (!solc.version().startsWith('0.8.30+')) throw new Error(`Unexpected compiler: ${solc.version()}`);
const input = {
  language: 'Solidity',
  sources: { [name]: { content: fs.readFileSync(path.join(root, name), 'utf8') } },
  settings: {
    optimizer: { enabled: true, runs: 1 },
    viaIR: true,
    metadata: { appendCBOR: false },
    evmVersion: 'shanghai',
    outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object', 'evm.deployedBytecode.object', 'metadata'] } }
  }
};
const output = JSON.parse(solc.compile(JSON.stringify(input), { import: requested => {
  // Restrict compiler imports to the installed OpenZeppelin package.
  if (!requested.startsWith('@openzeppelin/contracts/')) return { error: 'Unsupported import: '+requested };
  const target = path.resolve(root, 'node_modules', requested);
  const allowed = path.resolve(root, 'node_modules', '@openzeppelin', 'contracts') + path.sep;
  if (!target.startsWith(allowed)) return { error: 'Import escapes package' };
  try { return { contents: fs.readFileSync(target, 'utf8') }; }
  catch { return { error: `Missing ${requested}. Run npm install first.` }; }
}}));
for (const diagnostic of output.errors ?? []) console.error(diagnostic.formattedMessage);
if (output.errors?.some(e => e.severity === 'error')) process.exit(1);
const contract = output.contracts[name].AgriChainRegistryV5;
const runtimeBytes = contract.evm.deployedBytecode.object.length / 2;
if (runtimeBytes > 24576) throw new Error(`Runtime exceeds EIP-170: ${runtimeBytes} bytes`);
fs.mkdirSync(path.join(root, 'artifacts'), { recursive: true });
fs.writeFileSync(path.join(root, 'artifacts/AgriChainRegistryV5.json'), JSON.stringify({
  contractName: 'AgriChainRegistryV5', compiler: solc.version(), runtimeBytes,
  abi: contract.abi, bytecode: '0x'+contract.evm.bytecode.object,
  deployedBytecode: '0x'+contract.evm.deployedBytecode.object, metadata: JSON.parse(contract.metadata)
}, null, 2));
console.log(`Compiled AgriChainRegistryV5 with ${solc.version()} (${runtimeBytes} runtime bytes).`);
