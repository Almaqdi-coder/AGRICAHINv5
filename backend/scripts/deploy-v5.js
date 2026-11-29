import fs from 'node:fs';
import { ContractFactory, ZeroAddress } from 'ethers';
import { localProvider } from './local-provider.js';

const existingConfig = new URL('../deployments/local.json', import.meta.url);
if (fs.existsSync(existingConfig)) {
  const existing = JSON.parse(fs.readFileSync(existingConfig, 'utf8'));
  const providerCheck = await localProvider();
  try {
    const code = await providerCheck.getCode(existing.address);
    if (code && code !== '0x') {
      throw Error(`Registry V${existing.version || 1} is already deployed at ${existing.address}. Start the saved chain instead of redeploying.`);
    }
  } finally {
    providerCheck.destroy();
  }
}

const provider = await localProvider();
try {
  const artifact = JSON.parse(fs.readFileSync(new URL('../artifacts/AgriChainRegistryV5.json', import.meta.url), 'utf8'));
  const signer = await provider.getSigner(0);
  const admin = await signer.getAddress();
  const contract = await new ContractFactory(artifact.abi, artifact.bytecode, signer).deploy(admin, 3600, ZeroAddress);
  const receipt = await contract.deploymentTransaction().wait();
  const address = await contract.getAddress();
  const deployment = {
    version: 5,
    chainId: 31337,
    address,
    admin,
    adminTransferDelay: 3600,
    transactionHash: receipt.hash,
    deploymentBlock: receipt.blockNumber,
    abi: artifact.abi
  };
  fs.mkdirSync(new URL('../deployments/', import.meta.url), { recursive: true });
  fs.writeFileSync(new URL('../deployments/local.json', import.meta.url), JSON.stringify(deployment, null, 2));
  fs.writeFileSync(new URL('../../frontend/config/deployment.json', import.meta.url), JSON.stringify(deployment, null, 2));
  console.log(`AgriChainRegistryV5 deployed: ${address}\nSynced backend/deployments/local.json and frontend/config/deployment.json.`);
} finally {
  provider.destroy();
}
