const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { createStorage } = require('./server/storage.cjs');
const { createSharing } = require('./server/sharing.cjs');
const { createAdminAccess } = require('./server/admin-access.cjs');
const { createPlans } = require('./server/packaging-plans.cjs');

function createApp(options = {}) {
  const root = __dirname;
  const distRoot = path.resolve(root, '..', 'dist');
  const storage = createStorage(options);
  const plans = createPlans(options);
  const sharing = createSharing(options);
  const admin = createAdminAccess({
    ...options,
    remoteWalletAllowed: sharing.member,
    publicOrigin: sharing.origin
  });

  const types = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml'
  };

  const server = http.createServer(async (req, res) => {
    const port = server.address().port;
    const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
    const host = req.headers.host;
    const origin = req.headers.origin;
    let url;
    try {
      url = new URL(req.url, `http://${host}`);
    } catch {
      res.writeHead(400);
      res.end();
      return;
    }

    req.isShared = host === sharing.host || !!req.headers['cf-ray'] || !!req.headers['cf-connecting-ip'];
    const validHost = hosts.includes(host) || (sharing.host && host === sharing.host);
    const validOrigin = !origin || origin === `http://${host}` || origin === sharing.origin;
    if (!validHost || (req.isShared && !sharing.origin) || ((!validOrigin || req.headers['sec-fetch-site'] === 'cross-site') && url.pathname !== '/rpc')) {
      res.writeHead(403);
      res.end('Use the configured AgriChain address.');
      return;
    }

    if (url.pathname === '/api/connection') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({
        shared: req.isShared,
        rpcUrl: req.isShared ? sharing.origin + '/rpc' : (options.planRPC || 'http://127.0.0.1:8545'),
        chainId: 31337
      }));
      return;
    }

    if (url.pathname === '/rpc') {
      if (!sharing.origin) { res.writeHead(404); res.end(); return; }
      await sharing.proxy(req, res);
      return;
    }

    if (req.isShared && !sharing.limit(req, 'web', 1200)) {
      res.writeHead(429);
      res.end('Please wait before retrying.');
      return;
    }

    if (url.pathname.startsWith('/api/share/')) {
      if (!sharing.origin) { res.writeHead(404); res.end(); return; }
      await sharing.auth(req, res, url);
      return;
    }

    if (req.isShared && req.method === 'POST' && (url.pathname.startsWith('/api/storage') || url.pathname === '/api/packaging-plans')) {
      try {
        if (!sharing.limit(req, 'upload', 20) || !await sharing.authorized(req)) {
          res.writeHead(403, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Sign in with your registered personal wallet before uploading. Public development wallets are local-only.' }));
          return;
        }
      } catch {
        res.writeHead(503);
        res.end('Blockchain unavailable.');
        return;
      }
    }

    if (url.pathname.startsWith('/api/admin/')) { await admin.handle(req, res, url); return; }
    if (url.pathname === '/api/packaging-plans') { await plans.handle(req, res, url); return; }
    if (url.pathname.startsWith('/api/')) { await storage.handle(req, res, url); return; }

    if (!['GET', 'HEAD'].includes(req.method)) {
      res.writeHead(405);
      res.end();
      return;
    }

    let pathname;
    try {
      pathname = decodeURIComponent(url.pathname);
    } catch {
      res.writeHead(400);
      res.end();
      return;
    }

    // Only public frontend assets are served. Server code and configuration secrets stay private.
    if (pathname === '/') pathname = '/index.html';
    const isAllowedStatic =
      pathname === '/index.html' ||
      pathname === '/review.html' ||
      /^\/assets\/(?:images\/)?[a-zA-Z0-9._-]+\.(?:png|jpg|jpeg|webp|svg|js|css)$/.test(pathname) ||
      /^\/config\/(deployment|registries)\.json$/.test(pathname) ||
      /^\/(?:js|css)\/[a-zA-Z0-9_./-]+\.(?:js|mjs|css)$/.test(pathname);

    if (pathname.split('/').some((part) => part.startsWith('.')) || !isAllowedStatic) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }

    if (pathname === '/review.html' && !await admin.authorized(req)) {
      const page = fs.readFileSync(path.join(root, 'admin-login.html'));
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(page);
      return;
    }

    // Prefer Vite-built dist/ for index.html and bundled assets/* when present,
    // while keeping config/* and js/vendor/* directly available from frontend/.
    const useDist = fs.existsSync(path.join(distRoot, 'index.html')) &&
      (pathname === '/index.html' || /^\/assets\/[a-zA-Z0-9._-]+\.(?:js|css)$/.test(pathname));

    const baseDir = useDist ? distRoot : root;
    const file = path.resolve(baseDir, '.' + pathname);
    const relative = path.relative(baseDir, file);
    if (relative.startsWith('..') || path.isAbsolute(relative)) {
      res.writeHead(404);
      res.end();
      return;
    }

    fs.stat(file, (error, stat) => {
      if (error || !stat.isFile()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      res.writeHead(200, {
        'Content-Type': types[path.extname(file)] || 'application/octet-stream',
        'Content-Length': stat.size,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff'
      });
      if (req.method === 'HEAD') res.end();
      else fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
    });
  });

  server.requestTimeout = 60000;
  server.headersTimeout = 15000;
  return server;
}

if (require.main === module) {
  const env = path.join(__dirname, '.env');
  if (fs.existsSync(env)) process.loadEnvFile(env);
  const server = createApp({
    shareOrigin: process.env.SHARE_ORIGIN || '',
    jwt: process.env.PINATA_JWT || '',
    gateway: process.env.PINATA_GATEWAY || 'gateway.pinata.cloud'
  });
  const port = Number(process.env.PORT || 8080);
  server.on('error', (error) => {
    console.error(error.code === 'EADDRINUSE' ? `Port ${port} is in use. Stop the previous frontend server first.` : error.message);
    process.exitCode = 1;
  });
  server.listen(port, '127.0.0.1', () => {
    console.log(`AgriChain ready: http://127.0.0.1:${port}/?mode=live\nPinata: ${process.env.PINATA_JWT ? 'key configured' : 'not configured; see IPFS_SETUP.md'}\nKeep the blockchain terminal running.`);
  });
}

module.exports = { createApp };
