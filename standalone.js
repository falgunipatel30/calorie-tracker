// Runs before the app when it is hosted outside Claude (for example on GitHub Pages).
// Entries are kept in this browser. Photo and text lookup go through your own small server (see worker/).
{
const KEY = 'calorie-tracker', AI = 'calorie-tracker-ai';
window.STANDALONE = true;
const read = k => { try { return JSON.parse(localStorage.getItem(k)) } catch { return null } };
const ai = read(AI) || {};

// Shrinks a photo to a JPEG of at most 1280 px, which also drops its location data.
async function shrink(file) {
  let bmp;
  try { bmp = await createImageBitmap(file) } catch { throw { code: 'image_rejected' } }
  const k = Math.min(1, 1280 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', .85).split(',')[1];
}

const sample = {
  limits: async () => ({ images: {} }),
  async json(prompt, o = {}) {
    const image = o.images ? await shrink(o.images) : undefined;
    let res;
    try {
      res = await fetch(ai.url, { method: 'POST', signal: o.signal, headers: { 'content-type': 'application/json', 'x-app-code': ai.code || '' }, body: JSON.stringify({ prompt, image }) });
    } catch (e) {
      throw o.signal?.aborted ? { code: 'cancelled' } : { code: 'custom', message: 'The lookup server could not be reached. Check your connection and the server address.' };
    }
    if (res.status === 401) throw { code: 'custom', message: 'The access code was not accepted. Check it under Edit plan.' };
    if (res.status === 429) throw { code: 'rate_limited' };
    if (!res.ok) throw { code: 'custom', message: 'The lookup server had a problem. Try again, or enter the calories yourself.' };
    const { text = '' } = await res.json(), a = text.search(/[[{]/), b = Math.max(text.lastIndexOf(']'), text.lastIndexOf('}'));
    try { return JSON.parse(text.slice(a, b + 1)) } catch { throw { code: 'invalid_json' } }
  }
};
window.claude = { use: async name => name === 'sample' && ai.url ? sample : null };

if ('serviceWorker' in navigator && location.protocol === 'https:' || location.hostname === 'localhost') navigator.serviceWorker?.register('sw.js');

addEventListener('DOMContentLoaded', () => {
  const box = document.createElement('div');
  box.innerHTML = `<style>#mydata{border-top:1px solid var(--line);margin-top:22px;padding-top:20px}#mydata h2{font-size:20px}#mydata details{margin-top:18px}#mydata summary{cursor:pointer;min-height:44px;display:flex;align-items:center;font-weight:600}#mydata label{margin-bottom:12px}#mydata a{color:var(--hot)}</style>
  <div id="mydata"><h2>Your data</h2><p class="soft" style="margin:6px 0 14px">Everything is saved in this browser only. Clearing browser data deletes it, so download a backup now and then.</p>
  <div class="row"><button type="button" id="d-save">Download backup</button><button type="button" id="d-load">Restore backup</button><button type="button" id="d-wipe">Delete everything</button></div>
  <input type="file" id="d-file" accept=".json,application/json" hidden><p id="d-msg" role="status" style="margin-top:10px"></p>
  <details><summary>Connect photo lookup</summary><p class="soft" style="margin-bottom:12px">Optional. Needs your own lookup server; the README explains how to set one up. Photos and food descriptions you look up are sent there, and on to Anthropic.</p>
  <label>Server address<input id="d-url" type="url" placeholder="https://calorie-lookup.example.workers.dev" autocomplete="off"></label><label>Access code<input id="d-key" type="password" autocomplete="off"></label><button type="button" id="d-ai">Save connection</button></details>
  <p style="margin-top:14px"><a href="privacy.html">Privacy</a></p></div>`;
  document.getElementById('plan').append(box);
  // The companion workout app on the same site
  const gym = document.createElement('a');
  gym.href = '../gym-coach/'; gym.textContent = 'Open Gym coach for a workout';
  gym.style.cssText = 'display:flex;align-items:center;justify-content:center;min-height:48px;margin-top:10px;border-radius:12px;background:var(--btn);color:var(--btnink);font-weight:700;text-decoration:none';
  document.getElementById('hab').after(gym);
  const $ = i => document.getElementById(i), say = t => $('d-msg').textContent = t;
  $('d-url').value = ai.url || ''; $('d-key').value = ai.code || '';
  $('d-save').onclick = () => {
    const d = localStorage.getItem(KEY);
    if (!d) return say('There is nothing to back up yet.');
    const a = document.createElement('a'), n = new Date();
    a.href = URL.createObjectURL(new Blob([d], { type: 'application/json' }));
    a.download = `calorie-backup-${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}.json`;
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); say('Backup downloaded.');
  };
  $('d-load').onclick = () => $('d-file').click();
  $('d-file').onchange = async e => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    try {
      const v = JSON.parse(await f.text()), p = v?.profile;
      if (!p || !(p.target > 0) || !(p.goal > 0) || !(p.start > 0)) throw 0;
      for (const k in v) if (k.startsWith('day-') && (!/^day-\d{4}-\d\d-\d\d$/.test(k) || (v[k].items && !Array.isArray(v[k].items)))) throw 0;
      if (localStorage.getItem(KEY) && !confirm('Replace everything saved here with this backup?')) return;
      localStorage.setItem(KEY, JSON.stringify(v)); location.reload();
    } catch { say('That file is not a backup from this app.') }
  };
  $('d-wipe').onclick = () => { if (confirm('Delete all your entries from this browser? This cannot be undone.')) { localStorage.removeItem(KEY); localStorage.removeItem(AI); location.reload() } };
  $('d-ai').onclick = () => {
    const url = $('d-url').value.trim();
    if (url && !/^https:\/\//.test(url)) return say('The server address must start with https://');
    if (url) localStorage.setItem(AI, JSON.stringify({ url, code: $('d-key').value.trim() })); else localStorage.removeItem(AI);
    location.reload();
  };
});
}
