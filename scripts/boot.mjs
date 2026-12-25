// Where does the start-up time go? Usage: node scripts/boot.mjs [url]. PROF=1 adds the slowest functions.
import { play } from './lib.mjs';

let cdp;
const before = async (page) => {
await page.addInitScript(() => {
  window.__marks = [];
  new MutationObserver(() => {
    const el = document.getElementById('bootText');
    const t = el?.textContent;
    if (t && window.__marks.at(-1)?.[0] !== t) window.__marks.push([t, Math.round(performance.now())]);
  }).observe(document, { subtree: true, childList: true, characterData: true });
});
cdp = await page.context().newCDPSession(page);
if (process.env.PROF) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.start'); }
};
await play({ url: process.argv[2], before }, async (page) => {
console.log(JSON.stringify(await page.evaluate(() => [...window.__marks, ['menu', Math.round(performance.now())]])));
if (process.env.PROF) {
  const { profile } = await cdp.send('Profiler.stop');
  const self = new Map();
  const dt = profile.timeDeltas;
  profile.samples.forEach((id, i) => self.set(id, (self.get(id) ?? 0) + dt[i]));
  const by = new Map();
  for (const n of profile.nodes) {
    const k = `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.split('/').pop().split('?')[0]}:${n.callFrame.lineNumber}`;
    by.set(k, (by.get(k) ?? 0) + (self.get(n.id) ?? 0));
  }
  for (const [k, v] of [...by].sort((a, b) => b[1] - a[1]).slice(0, 14)) console.log((v / 1000).toFixed(0).padStart(6), 'ms', k);
}

});
