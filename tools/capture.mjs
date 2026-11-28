// Development tool (not shipped): drives headless Chrome over the DevTools protocol to take the real
// screenshots of the game at ?shot=... scenes. It waits for window.__shotReady, then captures a JPEG.
// Usage: node tools/capture.mjs <baseUrl> <out.jpg> <query> [width] [height] [quality]
import { writeFileSync } from 'node:fs';

const [baseUrl, outPath, query, widthArg, heightArg, qualityArg] = process.argv.slice(2);
const width = Number(widthArg) || 1280;
const height = Number(heightArg) || 720;
const quality = Number(qualityArg) || 86;

const list = await (await fetch('http://127.0.0.1:9222/json/list')).json();
const page = list.find((t) => t.type === 'page');
if (!page) throw new Error('no page target');

const ws = new WebSocket(page.webSocketDebuggerUrl);
let nextId = 1;
const pending = new Map();
ws.addEventListener('message', (event) => {
  const msg = JSON.parse(event.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) reject(new Error(JSON.stringify(msg.error)));
    else resolve(msg.result);
  }
});
await new Promise((resolve, reject) => {
  ws.addEventListener('open', resolve, { once: true });
  ws.addEventListener('error', reject, { once: true });
});

const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = nextId;
    nextId += 1;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: `${baseUrl}${query}` });

const deadline = Date.now() + 30000;
let ready = false;
while (Date.now() < deadline && !ready) {
  await sleep(150);
  try {
    const result = await send('Runtime.evaluate', { expression: 'Boolean(window.__shotReady)', returnByValue: true });
    ready = result.result && result.result.value === true;
  } catch {
    ready = false;
  }
}
if (!ready) throw new Error('scene never became ready');
await sleep(400);
const shot = await send('Page.captureScreenshot', { format: 'jpeg', quality, fromSurface: true });
const bytes = Buffer.from(shot.data, 'base64');
writeFileSync(outPath, bytes);
console.log(`${outPath} ${(bytes.length / 1024).toFixed(1)} KB ${width}x${height}`);
ws.close();
