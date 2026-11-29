import fs from 'node:fs';
import { ContractFactory } from 'ethers';
import { localProvider } from './local-provider.js';

const existingConfig = new URL('../deployments/local.json', import.meta.url);
if (fs.existsSync(existingConfig) && JSON.parse(fs.readFileSync(existingConfig)).version === 2) throw Error('Products V2 is already active. Start the saved chain; do not redeploy the legacy contract.');
const provider = await localProvider();
try {
  const artifact = JSON.parse(fs.readFileSync(new URL('../artifacts/AgriChainRegistry.json', import.meta.url)));
  const signer = await provider.getSigner(0);
  const admin = await signer.getAddress();
  const contract = await new ContractFactory(artifact.abi, artifact.bytecode, signer).deploy(admin, 3600);
  const receipt = await contract.deploymentTransaction().wait();
  const address = await contract.getAddress();
  const deployment = { chainId: 31337, address, admin, adminTransferDelay: 3600,
    transactionHash: receipt.hash, deploymentBlock: receipt.blockNumber, abi: artifact.abi };
  fs.mkdirSync(new URL('../deployments/', import.meta.url), { recursive: true });
  fs.writeFileSync(new URL('../deployments/local.json', import.meta.url), JSON.stringify(deployment,null,2));
  console.log(`Local registry deployed: ${address}\nSaved deployments/local.json\nNext: npm run demo:local`);
} finally { provider.destroy(); }
