import { JsonRpcProvider } from 'ethers';

// Deployment/demo scripts are intentionally limited to a loopback development node.
export async function localProvider() {
  const url = new URL(process.env.LOCAL_RPC_URL || 'http://127.0.0.1:8545');
  if (url.protocol !== 'http:' || !['127.0.0.1','localhost','[::1]'].includes(url.hostname)) {
    throw new Error('Use a loopback HTTP development node for this milestone.');
  }
  const provider = new JsonRpcProvider(url.href, undefined, { cacheTimeout: -1 });
  const network = await provider.getNetwork();
  if (network.chainId !== 31337n) { provider.destroy(); throw new Error('Expected local chain ID 31337.'); }
  return provider;
}
