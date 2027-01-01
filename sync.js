/* Saves on this phone first, then sends to your sheet. Unsent changes wait and retry. */
(function () {
  'use strict';
  const KEYS = { settings: 'key' };
  const TABS = ['settings', 'accounts', 'categories', 'transactions', 'budget', 'ious', 'checks', 'past'];
  const read = (k, d) => { try { const v = localStorage.getItem('money.' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } };
  const write = (k, v) => { try { v === null ? localStorage.removeItem('money.' + k) : localStorage.setItem('money.' + k, JSON.stringify(v)); } catch (e) { /* storage full or blocked */ } };

  const S = { cfg: read('cfg', null), data: read('data', null), queue: read('queue', []), at: read('at', null), hide: true, info: read('info', {}), demo: false, busy: false, error: null, onChange() {} };

  function apply(data, ops) {
    ops.forEach(o => {
      const key = KEYS[o.tab] || 'id', list = data[o.tab] = data[o.tab] || [];
      const i = list.findIndex(r => String(r[key]) === String(o.row[key]));
      if (o.op === 'delete') { if (i >= 0) list.splice(i, 1); }
      else if (i >= 0) list[i] = { ...list[i], ...o.row }; else list.push({ ...o.row });
    });
  }
  async function call(action, more, cfg) {
    cfg = cfg || S.cfg;
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 60000);
    let res;
    try {
      // text/plain keeps this a simple request, which is the only kind Apps Script accepts from another site
      res = await fetch(cfg.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action, pass: cfg.pass, ...more }), redirect: 'follow', signal: stop.signal });
    } catch (e) { throw Object.assign(new Error('Could not reach your sheet. Check your connection and the app address.'), { code: 'network' }); }
    finally { clearTimeout(timer); }
    let out;
    try { out = JSON.parse(await res.text()); }
    catch (e) { throw Object.assign(new Error('That address did not answer as your script. Set its access to Anyone and copy the address that ends in /exec.'), { code: 'not_script' }); }
    if (!out.ok) throw Object.assign(new Error(out.error), { code: out.code });
    return out;
  }
  function keep() { if (S.demo) return; write('data', S.data); write('queue', S.queue); write('at', S.at); }

  const note = r => { S.info = { gemini: !!r.gemini, version: r.version }; if (!S.demo) write('info', S.info); };

  let again = false;
  S.sync = async function () {
    if (S.demo || !S.cfg) return;
    if (S.busy) { again = true; return; }
    S.busy = true; S.error = null; S.onChange(); let settled = false;
    try {
      do {
        again = false;
        while (S.queue.length) {
          const count = S.queue.length;
          await call('save', { ops: S.queue.slice(0, count).flat() });
          S.queue.splice(0, count); write('queue', S.queue);
        }
        const got = await call('load'), fresh = got.data; note(got);
        S.queue.forEach(ops => apply(fresh, ops)); // changes made while loading
        S.data = fresh; S.at = Date.now();
        if (!settled) { settled = true; const more = self.Money.settle(S.state()); if (more.length) { apply(S.data, more); S.queue.push(more); } } // rows you typed in the sheet
        keep();
      } while (again || S.queue.length);
    } catch (e) { S.error = e; keep(); }
    S.busy = false; S.onChange();
  };
  S.commit = function (ops) {
    apply(S.data, ops); const more = self.Money.settle(S.state()); apply(S.data, more); S.queue.push([...ops, ...more]); keep(); S.onChange(); S.sync();
  };
  S.connect = async function (url, pass) {
    const cfg = { url, pass }, out = await call('load', {}, cfg);
    if (S.cfg && S.cfg.url !== url) S.queue = [];
    S.demo = false; note(out); S.cfg = cfg; S.data = out.data; S.at = Date.now(); S.error = null;
    S.queue.forEach(ops => apply(S.data, ops)); write('cfg', cfg); keep();
  };
  S.disconnect = function () { ['cfg', 'data', 'queue', 'at', 'info'].forEach(k => write(k, null)); Object.assign(S, { cfg: null, data: null, queue: [], at: null, error: null, demo: false, info: {} }); };
  S.startDemo = function (today) { S.demo = true; S.queue = []; S.data = self.makeDemo(today); };
  S.scan = async function (image, mime, today) {
    if (S.demo) { await new Promise(r => setTimeout(r, 700)); return { type: 'expense', amount: 389, date: today, merchant: 'Jollibee', account_id: 'gcash', to_account_id: '', category_id: 'eating-out', income_type: '', reference: '9023 114 556781', unsure: ['category_id'] }; }
    return (await call('scan', { image, mime, today })).draft;
  };
  S.check = async function (image, mime, today, list) {
    if (S.demo) { await new Promise(r => setTimeout(r, 500)); return self.makeDemoScreen(S.state(), today, list); }
    return (await call('scan', { image, mime, today, mode: 'check' })).draft;
  };
  S.setKey = async function (key) { if (S.demo) throw new Error('Connect your sheet first. Sample data has nowhere to keep a key.'); await call('set_key', { key }); S.info.gemini = true; write('info', S.info); };
  /* The shape the money math expects */
  S.state = function () {
    const s = {}; TABS.forEach(t => { s[t] = S.data[t] || []; });
    s.settings = {}; (S.data.settings || []).forEach(r => { s.settings[r.key] = r.value; });
    const by = (a, b) => (Number(a.sort) || 999) - (Number(b.sort) || 999);
    s.accounts = [...s.accounts].sort(by); s.categories = [...s.categories].sort(by);
    return s;
  };
  self.Sync = S;
})();
