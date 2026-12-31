// Runs before the app when it is hosted outside Claude (for example on GitHub Pages).
// With firebase-config.js filled in, people sign in with Google and entries are saved to their account.
// Without it, entries are kept in this browser. Photo and text lookup go through your own small server (see worker/).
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

// ---- Google sign-in and saving per person (Firebase) ----
const cfg = window.FIREBASE_CONFIG, PHONE = 'calorie-tracker-phone-only', ENTRY = /^(profile|foods|day-\d{4}-\d\d-\d\d)$/;
const ready = new Promise(r => document.readyState === 'loading' ? addEventListener('DOMContentLoaded', r) : r());
let auth, db, user = null, entries = {};
const col = () => FB.collection(db, 'users', user.uid, 'entries');
const phoneOnly = () => { try { return localStorage.getItem(PHONE) === '1' } catch { return false } };
async function writeAll(data) {
  const ids = Object.keys(data).filter(k => ENTRY.test(k));
  for (let i = 0; i < ids.length; i += 400) {
    const b = FB.writeBatch(db);
    ids.slice(i, i + 400).forEach(k => b.set(FB.doc(col(), k), data[k]));
    await b.commit();
  }
}
function gate() {
  const g = document.createElement('div');
  g.id = 'gate';
  g.innerHTML = `<style>#gate{position:fixed;inset:0;z-index:50;overflow:auto;display:grid;place-items:center;padding:28px 22px;background:radial-gradient(120% 70% at 50% 28%,#39415c,#181b27 62%,#0e0f14)}#gate>div{width:100%;max-width:380px;text-align:center}#gate img{width:112px;height:112px;border-radius:30px;box-shadow:0 18px 50px #0009}#gate h1{font-size:36px;margin:26px 0 10px}#gate p{color:#cdd1e0;font-size:17px}#gate button{width:100%;min-height:56px;font-size:18px;margin-top:14px}#gate .g{background:#fff;color:#14151c;border-color:#fff;font-weight:700;margin-top:30px}#gate .n{background:none;border-color:#4a5068}#gate .err{min-height:1.5em;margin-top:14px;font-size:16px}#gate a{color:#cdd1e0}</style>
  <div><img src="icons/icon-192.png" alt=""><h1>Track what you eat</h1><p>Sign in to save your meals and progress to your own account and use them on any phone.</p>
  <button type="button" class="g">Continue with Google</button><button type="button" class="n">Use without an account</button><p class="err" role="alert"></p><p style="font-size:14px"><a href="privacy.html">Privacy</a></p></div>`;
  document.body.append(g);
  return g;
}
const signInError = c => ({ 'auth/popup-blocked': 'Your browser blocked the Google window. Allow pop-ups for this site, then try again.', 'auth/popup-closed-by-user': 'Sign-in was closed before it finished.', 'auth/cancelled-popup-request': '', 'auth/network-request-failed': 'No connection. Check your internet and try again.', 'auth/unauthorized-domain': 'This web address is not allowed yet. Add it under Authorized domains in Firebase.', 'auth/operation-not-allowed': 'Google sign-in is not turned on in Firebase yet.' })[c] ?? 'Sign-in did not work. Try again.';

// Entries made on this phone before signing in can be added to the account.
async function offerPhoneEntries() {
  const mine = read(KEY), asked = 'calorie-tracker-asked-' + user.uid;
  if (!mine?.profile || localStorage.getItem(asked)) return;
  let have;
  try { have = new Set((await FB.getDocsFromServer(col())).docs.map(d => d.id)) } catch { return }
  if (confirm(`Add the entries saved on this phone to ${user.email}? Days already in the account stay as they are.`)) {
    try {
      await writeAll(Object.fromEntries(Object.entries(mine).filter(([k]) => !have.has(k))));
      localStorage.removeItem(KEY);
    } catch { alert('Your entries could not be added just now. They are still on this phone.') }
  } else localStorage.setItem(asked, '1');
}

// Resolves with the signed-in person, or null when the app should save on this phone only.
const session = !cfg || phoneOnly() ? Promise.resolve(null) : (async () => {
  await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'firebase.js'; s.onload = ok; s.onerror = no; document.head.append(s) });
  const app = FB.initializeApp(cfg);
  auth = FB.initializeAuth(app, { persistence: [FB.indexedDBLocalPersistence, FB.browserLocalPersistence], popupRedirectResolver: FB.browserPopupRedirectResolver });
  db = FB.initializeFirestore(app, { localCache: FB.persistentLocalCache({ tabManager: FB.persistentMultipleTabManager() }) });
  await ready;
  user = await new Promise(done => {
    let g;
    FB.onAuthStateChanged(auth, u => {
      if (u) { g?.remove(); return done(u) }
      if (user) return location.reload(); // signed out in another tab
      if (g) return;
      g = gate();
      const say = t => g.querySelector('.err').textContent = t;
      g.querySelector('.g').onclick = () => { say(''); const p = new FB.GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' }); FB.signInWithPopup(auth, p).catch(e => say(signInError(e.code))) };
      g.querySelector('.n').onclick = () => { localStorage.setItem(PHONE, '1'); g.remove(); done(null) };
    });
  });
  if (user) { window.USER_NAME = (user.displayName || '').split(' ')[0].slice(0, 20); await offerPhoneEntries() }
  return user;
})();
session.catch(() => ready.then(() => { const s = document.getElementById('status'); s.hidden = false; s.textContent = 'Sign-in could not start. Check your connection and reload the page.' }));

const failed = e => { const s = document.getElementById('status'); s.hidden = false; s.textContent = e.code === 'permission-denied' ? 'Your account is not allowed to save yet. The database rules need to be published in Firebase.' : 'Your last change could not be saved to your account. Reload and try again.' };
const store = {
  collection: () => ({
    // Firestore keeps the change on the phone at once and uploads it when there is a connection.
    doc: id => ({ set: async v => { FB.setDoc(FB.doc(col(), id), v).catch(failed) } }),
    onSnapshot: (next, error) => FB.onSnapshot(col(), { includeMetadataChanges: true }, s => {
      entries = Object.fromEntries(s.docs.map(d => [d.id, d.data()]));
      next({ docs: s.docs.map(d => ({ id: d.id, data: () => d.data() })), metadata: { fromCache: s.metadata.fromCache && s.empty } });
    }, e => { error(e); if (e.code === 'permission-denied') failed(e) })
  })
};
window.claude = { use: async name => {
  if (name === 'sample') return ai.url ? sample : null;
  let u; try { u = await session } catch { return new Promise(() => {}) }
  return !u ? null : name === 'db' ? store : name === 'user' ? { id: async () => u.uid } : null;
} };


if ('serviceWorker' in navigator && location.protocol === 'https:' || location.hostname === 'localhost') navigator.serviceWorker?.register('sw.js');

addEventListener('DOMContentLoaded', () => {
  const box = document.createElement('div');
  box.innerHTML = `<style>#mydata{border-top:1px solid var(--line);margin-top:22px;padding-top:20px}#mydata h2{font-size:20px}#mydata details{margin-top:18px}#mydata summary{cursor:pointer;min-height:44px;display:flex;align-items:center;font-weight:600}#mydata label{margin-bottom:12px}#mydata a{color:var(--hot)}</style>
  <div id="mydata"><div id="d-acc" hidden style="margin-bottom:22px"><h2>Your account</h2><p id="d-who" class="soft" style="margin:6px 0 14px;overflow-wrap:anywhere"></p><button type="button" id="d-sign"></button></div><h2>Your data</h2><p id="d-where" class="soft" style="margin:6px 0 14px">Everything is saved in this browser only. Clearing browser data deletes it, so download a backup now and then.</p>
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
  session.then(u => {
    if (!cfg) return;
    $('d-acc').hidden = false;
    if (!u) {
      $('d-who').textContent = 'You are using the app without an account.'; $('d-sign').textContent = 'Sign in with Google';
      return $('d-sign').onclick = () => { localStorage.removeItem(PHONE); location.reload() };
    }
    $('d-who').textContent = 'Signed in as ' + u.email; $('d-sign').textContent = 'Sign out';
    $('d-where').textContent = 'Saved to your account and available wherever you sign in. Only you can see it in the app.';
    $('d-wipe').textContent = 'Delete my account and data';
    $('d-sign').onclick = async () => {
      const sent = await Promise.race([FB.waitForPendingWrites(db).then(() => true), new Promise(r => setTimeout(r, 4000, false))]);
      if (!sent && !confirm('Some entries have not been uploaded yet and would be lost. Sign out anyway?')) return;
      user = null; await FB.signOut(auth); await clearCopy(); location.reload();
    };
  }).catch(() => {});
  // Leaves nothing of this person's entries on a shared phone
  const clearCopy = async () => { try { await FB.terminate(db); await FB.clearIndexedDbPersistence(db) } catch {} };
  $('d-save').onclick = () => {
    const d = user ? (entries.profile ? JSON.stringify(entries) : '') : localStorage.getItem(KEY);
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
      if (user) { if (!confirm('Add this backup to your account? Days in the backup replace the same days in your account.')) return; say('Restoring…'); await writeAll(v); return say('Backup restored.') }
      if (localStorage.getItem(KEY) && !confirm('Replace everything saved here with this backup?')) return;
      localStorage.setItem(KEY, JSON.stringify(v)); location.reload();
    } catch (e) { say(e?.code ? 'The backup could not be saved to your account. Try again.' : 'That file is not a backup from this app.') }
  };
  $('d-wipe').onclick = async () => {
    if (user) {
      if (!confirm('Delete your account and every entry in it? This cannot be undone. Google will ask you to confirm it is you.')) return;
      try {
        await FB.reauthenticateWithPopup(user, new FB.GoogleAuthProvider());
        const all = (await FB.getDocsFromServer(col())).docs;
        for (let i = 0; i < all.length; i += 400) { const b = FB.writeBatch(db); all.slice(i, i + 400).forEach(d => b.delete(d.ref)); await b.commit() }
        const u = user; user = null; await FB.deleteUser(u); await clearCopy(); location.reload();
      } catch (e) { say(e.code?.startsWith('auth/') ? signInError(e.code) : 'Your account could not be deleted just now. Try again.') }
      return;
    }
    if (confirm('Delete all your entries from this browser? This cannot be undone.')) { localStorage.removeItem(KEY); localStorage.removeItem(AI); location.reload() }
  };
  $('d-ai').onclick = () => {
    const url = $('d-url').value.trim();
    if (url && !/^https:\/\//.test(url)) return say('The server address must start with https://');
    if (url) localStorage.setItem(AI, JSON.stringify({ url, code: $('d-key').value.trim() })); else localStorage.removeItem(AI);
    location.reload();
  };
});
}
