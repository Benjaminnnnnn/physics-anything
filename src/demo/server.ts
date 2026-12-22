import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { renderDemoAppHtml } from './app.js';

export interface DemoServerHandle {
  port: number;
  baseUrl: string;
  brokenUrl: string;
  fixedUrl: string;
  close: () => Promise<void>;
}

export async function startDemoServer(port = 0): Promise<DemoServerHandle> {
  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
    const mode = reqUrl.searchParams.get('mode') === 'fixed' ? 'fixed' : 'broken';

    if (reqUrl.pathname === '/health') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
      return;
    }

    const html = renderDemoAppHtml(mode);
    res.writeHead(200, {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
    });
    res.end(html);
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve());
  });

  const addr = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  return {
    port: addr.port,
    baseUrl,
    brokenUrl: `${baseUrl}/?mode=broken`,
    fixedUrl: `${baseUrl}/?mode=fixed`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}
