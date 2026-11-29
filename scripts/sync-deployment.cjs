const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const source=path.join(root,'backend/deployments/local.json'),target=path.join(root,'frontend/config/deployment.json');
const deployment=JSON.parse(fs.readFileSync(source,'utf8'));
if(deployment.chainId!==31337||!/^0x[0-9a-fA-F]{40}$/.test(deployment.address)||!Array.isArray(deployment.abi))throw Error('Expected the local chain 31337 deployment.');
fs.copyFileSync(source,target);console.log('Frontend now uses local contract '+deployment.address+'. Reload the website.');
