// Hardhat supplies the local EVM. scripts/compile.js uses the pinned local solc.
export default {
  solidity: "0.8.30",
  networks: {
    local: { type: "edr-simulated", chainType: "l1", chainId: 31337 }
  }
};
