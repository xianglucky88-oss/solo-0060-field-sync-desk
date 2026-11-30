// Tiny Chrome DevTools Protocol client used only by dev tools and tests.
// Launches a headless Chromium, opens a page, and exposes `evaluate` plus a
// `close()`. No Playwright dependency.

import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import http from 'node:http';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(check, { timeout = 20_000, interval = 40, label = 'condition' } = {}) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const value = await check();
    if (value) return value;
    await sleep(interval);
  }
  throw new Error(`timed out waiting for ${label}`);
}

function blankServer() {
  const server = http.createServer((request, response) => {
    response.setHeader('content-type', 'text/html; charset=utf-8');
    response.end('<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>');
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

/** Launch headless Chromium. Returns { evaluate, close } for one page. */
export async function openBrowser({ executablePath, url, args = [], timeout = 60_000 } = {}) {
  if (!executablePath) throw new Error('executablePath is required');
  let server = null;
  let targetUrl = url;
  if (!targetUrl) {
    server = await blankServer();
    targetUrl = `http://127.0.0.1:${server.address().port}/`;
  }
  const profile = mkdtempSync(join(tmpdir(), 'field-sync-chrome-'));
  const child = spawn(executablePath, [
    '--headless', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    ...args, 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'ignore'] });

  let socket = null;
  let closed = false;

  async function close() {
    if (closed) return;
    closed = true;
    try { socket?.close(); } catch { /* ignore */ }
    child.kill('SIGKILL');
    await new Promise((resolve) => {
      if (child.exitCode !== null) return resolve();
      child.once('exit', resolve);
      setTimeout(resolve, 2000);
    });
    server?.close();
    for (let attempt = 0; attempt < 6; attempt++) {
      try { rmSync(profile, { recursive: true, force: true }); break; }
      catch { await sleep(100); }
    }
  }

  try {
    const portFile = join(profile, 'DevToolsActivePort');
    const devtoolsPort = await waitFor(() => {
      if (!existsSync(portFile)) return null;
      const lines = readFileSync(portFile, 'utf8').trim().split('\n');
      return Number(lines[0]) || null;
    }, { label: 'chrome devtools port', timeout: 20_000 });

    const target = await waitFor(async () => {
      try {
        const list = await fetch(`http://127.0.0.1:${devtoolsPort}/json/list`).then((response) => response.json());
        return list.find((entry) => entry.type === 'page' && entry.webSocketDebuggerUrl) || null;
      } catch { return null; }
    }, { label: 'page target' });

    socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true });
      socket.addEventListener('error', reject, { once: true });
    });

    let nextId = 1;
    const pending = new Map();
    const events = [];
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (message.id && pending.has(message.id)) {
        const { resolve, reject } = pending.get(message.id);
        pending.delete(message.id);
        if (message.error) reject(new Error(message.error.message));
        else resolve(message.result);
      } else if (message.method) {
        events.push(message);
      }
    });
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });

    await send('Runtime.enable');
    await send('Page.enable');
    await send('Page.navigate', { url: targetUrl });

    await waitFor(async () => {
      const { result } = await send('Runtime.evaluate', { expression: 'document.readyState', returnByValue: true });
      return result.value === 'complete';
    }, { label: 'page load', timeout: 20_000, interval: 60 });

    const exceptions = [];
    events.length = 0; // runtime.enable replay not needed

    async function evaluate(expression) {
      const evaluation = await send('Runtime.evaluate', {
        expression,
        awaitPromise: true,
        returnByValue: true,
        timeout,
        userGesture: true,
      });
      if (evaluation.exceptionDetails) {
        const text = evaluation.exceptionDetails.exception?.description || evaluation.exceptionDetails.text;
        throw new Error(text);
      }
      return evaluation.result.value;
    }

    return { evaluate, close, errors: exceptions, send };
  } catch (error) {
    await close();
    throw error;
  }
}

/** Launch a browser, evaluate one expression, and close. */
export async function withPage(expression, options = {}) {
  const browser = await openBrowser(options);
  try {
    return await browser.evaluate(expression);
  } finally {
    await browser.close();
  }
}
