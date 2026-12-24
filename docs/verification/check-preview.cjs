// Local browser smoke checks using Chrome's DevTools endpoint on port 9227.
const fs = require('node:fs');
const path = require('node:path');
const WebSocket = require('next/dist/compiled/ws');

(async () => {
  const pages = await (await fetch('http://localhost:9227/json')).json();
  const socket = new WebSocket(pages.find(page => page.type === 'page').webSocketDebuggerUrl);
  await new Promise(resolve => socket.once('open', resolve));
  let id = 0;
  const pending = new Map();
  socket.on('message', raw => {
    const data = JSON.parse(raw);
    if (pending.has(data.id)) {
      const { resolve, reject } = pending.get(data.id);
      pending.delete(data.id);
      data.error ? reject(new Error(data.error.message)) : resolve(data.result);
    }
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const next = ++id;
    pending.set(next, { resolve, reject });
    socket.send(JSON.stringify({ id: next, method, params }));
  });
  const evaluate = async expression => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value;
  const waitFor = expression => evaluate(`new Promise((resolve, reject) => { const started = Date.now(); const timer = setInterval(() => { if (${expression}) { clearInterval(timer); resolve(true); } else if (Date.now() - started > 20000) { clearInterval(timer); reject(new Error('Browser condition timed out')); } }, 100); })`);
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await send('Page.navigate', { url: 'http://localhost:3100/?checkIn=2027-01-10&checkOut=2027-01-12&guests=3' });
  await waitFor(`document.querySelector('h1') && document.fonts.status === 'loaded' && document.querySelector('img')?.complete`);
  const dimensions = await evaluate(`({ viewport: innerWidth, document: document.documentElement.scrollWidth })`);
  await evaluate(`document.querySelector('[aria-controls="mobile-navigation"]').click()`);
  await waitFor(`document.querySelector('#mobile-navigation')`);
  const menu = await evaluate(`document.querySelector('#mobile-navigation').innerText.includes('Manage booking')`);
  await evaluate(`document.querySelector('#mobile-navigation a').click()`);
  await waitFor(`!document.querySelector('#mobile-navigation')`);
  const details = await evaluate(`document.querySelector('a[href*="/rooms/"]').getAttribute('href')`);
  await evaluate('scrollTo(0, 0)');
  const screenshot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(__dirname, 'mobile.png'), Buffer.from(screenshot.data, 'base64'));
  const results = { dimensions, mobileMenuOpensAndCloses: menu, roomLinkPreservesSearch: details.includes('checkIn=2027-01-10') && details.includes('guests=3'), databaseConnected: false };
  fs.writeFileSync(path.join(__dirname, 'browser-results.json'), JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results));
  await send('Browser.close');
  socket.close();
  if (dimensions.document > dimensions.viewport || !menu || !results.roomLinkPreservesSearch) process.exitCode = 1;
})().catch(error => { console.error(error); process.exit(1); });
