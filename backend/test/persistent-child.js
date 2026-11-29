// Test process only. The real launcher does not accept remote shutdown commands.
import { startPersistentNode } from '../scripts/persistent-node.js';
const node = await startPersistentNode({ dataDir: process.env.TEST_CHAIN_DIR, port: 0,
  allowFresh: process.env.TEST_FRESH === 'yes', log: () => {} });
process.send({ port: node.port });
process.on('message', async message => { if (message === 'close') { await node.close(); process.exit(0); } });
