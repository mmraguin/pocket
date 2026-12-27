/* Screens. Money math lives in money.js and saving lives in sync.js. */
(function () {
  'use strict';
  const M = self.Money, S = self.Sync, $ = s => document.querySelector(s);
  const main = $('#main'), nav = $('#nav'), sheet = $('#sheet'), scrim = $('#scrim');
  const esc = v => String(v === undefined || v === null ? '' : v).replace(/[&<>"']/g, x => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[x]));
  const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const plain = n => { const a = Math.abs(n); return (n < 0 ? '−' : '') + '₱' + (a / 100).toLocaleString('en-PH', { minimumFractionDigits: a % 100 ? 2 : 0, maximumFractionDigits: 2 }); };
  const whole = n => S.hide ? '₱••••' : plain(Math.round(n / 100) * 100);
  const fmt = n => S.hide ? '₱••••' : plain(n);
  const dt = (s, o) => new Date(s + 'T00:00:00').toLocaleDateString('en-US', o || { month: 'short', day: 'numeric' });
  const mName = m => dt(m + '-01', { month: 'long', year: 'numeric' });
  const uid = p => p + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const put = (tab, row) => ({ tab, op: 'put', row: tab === 'settings' || tab === 'accounts' || tab === 'categories' ? row : { ...row, updated: new Date().toISOString() } });
  const del = (tab, id) => ({ tab, op: 'delete', row: { id } });
  const num = v => { const n = Number(String(v).replace(/[₱,\s]/g, '')); return isFinite(n) ? Math.round(n * 100) / 100 : NaN; };
  const live = r => r.active !== false;


  const svg = (k, c) => `<svg viewBox="0 0 24 24" aria-hidden="true"${c ? ` class="${c}"` : ''}>${self.ICONS[k] || self.ICONS.tag}</svg>`;
  const chev = svg('right', 'chev');
  const TYPES = { expense: 'Spent', income: 'Income', refund: 'Refund', transfer: 'Transfer', friend_paid: 'Friend paid', repay_in: 'Repaid to you', repay_out: 'You repaid', borrow: 'Borrowed', adjust: 'Balance fix' };

  const NONE = 'Pick one', FRIEND = '__friend';
  const hero = n => { const t = fmt(n), i = t.indexOf('.'); return i < 0 ? t : t.slice(0, i) + '<small>' + t.slice(i) + '</small>'; };
  /* Category icons follow the name */
  const LOOK = [[/rent|mortgage|house|home|condo/, 'home'], [/electric|power|meralco/, 'bolt'], [/water/, 'water'], [/internet|wifi|fib(er|re)/, 'wifi'], [/phone|mobile|load/, 'phone'], [/grocer|market/, 'cart'], [/\beat|food|dining|coffee|restaurant/, 'food'], [/transpo|\bcar\b|\bgas\b|grab|commute/, 'car'], [/health|med|doctor|dent/, 'heart'], [/\bpets?\b|\bcats?\b|\bdogs?\b|litter/, 'paw'], [/shop|cloth/, 'bag'], [/\bfun\b|movie|hobb|game/, 'fun'], [/subscr/, 'repeat'], [/emergency|insur/, 'shield'], [/year|annual/, 'year'], [/goal|saving/, 'flag'], [/school|tuition|class|course/, 'school'], [/gift|donat/, 'gift'], [/travel|trip|vacation/, 'plane']];
  const look = name => (LOOK.find(([r]) => r.test(String(name).toLowerCase())) || [0, 'tag'])[1];
  const tile = (icon, cls) => `<span class="ic ${cls || ''}">${svg(icon)}</span>`;
  const face = name => `<span class="ic pp">${esc(String(name).trim().charAt(0).toUpperCase() || '?')}</span>`;

  let tab = 'home', month = M.monthOf(today()), pick = '', q = '', acctFilter = '', shown = 60, F = null, Sh = null;

  /* ---------- Shared bits ---------- */
  const options = (list, val, blank) => (blank !== undefined ? `<option value="">${esc(blank)}</option>` : '') + list.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(val) ? ' selected' : ''}>${esc(t)}</option>`).join('');
  const acctOpts = (s, val, blank, extra) => options([...s.accounts.filter(a => live(a) || a.id === val).map(a => [a.id, a.name]), ...(extra || [])], val, blank);
  const catOpts = (s, val, blank) => options(s.categories.filter(k => live(k) || k.id === val).map(k => [k.id, k.name]), val, blank);
  const nameOf = (list, id) => (list.find(r => r.id === id) || {}).name || '';
  const toast = t => { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 2400); };
  const groups = s => { const g = []; s.categories.filter(live).forEach(k => { const n = k.group || 'Other'; let x = g.find(y => y.name === n); if (!x) g.push(x = { name: n, items: [] }); x.items.push(k); }); return g; };
  const field = (label, control, cls) => `<label class="f ${cls || ''}"><span>${label}</span>${control}</label>`;
  const byDate = (a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : String(b.id) < String(a.id) ? -1 : 1;
  const lastCheck = (s, id) => s.checks.filter(k => k.account_id === id).sort(byDate)[0];
  function syncLine() {
    if (S.demo) return 'Sample data';
    if (S.error) return S.error.message;
    if (S.busy) return S.queue.length ? 'Saving' : 'Updating';
    return S.at ? 'Updated ' + new Date(S.at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '';
  }

  /* ---------- Home ---------- */
  function track(s, t) {
    const w = M.payWindow(s, t), end = M.payWindow(s, w.next).next, from = w.last || t, span = M.daysBetween(from, end), x = d => M.daysBetween(from, d) / span * 100;
    const lab = (d, a, c) => { const p = x(d); return `<span class="${c} ${p < 9 ? 's' : p > 90 ? 'e' : ''}" style="left:${p}%">${a} ${dt(d)}</span>`; };
    let out = `<em style="left:${x(w.next)}%"></em><em style="left:100%"></em>` + lab(w.next, 'Payday', 'up') + (100 - x(w.next) > 42 ? lab(end, 'Payday', 'up') : '');
    const card = s.accounts.find(a => a.type === 'card' && live(a));
    if (card) {
      const b = M.cardBill(s, card, t); let last = -99;
      [[b.closed, 'Cutoff'], [b.due, 'Card due'], [b.nextClose, 'Cutoff'], [b.nextDue, 'Card due']].filter(([d]) => d >= t && d <= end).sort((a, z) => a[0] < z[0] ? -1 : 1).forEach(([d, a]) => { out += `<em class="c" style="left:${x(d)}%"></em>`; if (x(d) - last > 34) { out += lab(d, a, 'dn'); last = x(d); } });
    }
    return `<div class="track" role="img" aria-label="Next payday ${dt(w.next)}, then ${dt(end)}"><div class="bar"><i style="width:${x(t)}%"></i></div>${out}<u style="left:${x(t)}%"></u></div>`;
  }
  function todo(s, t) {
    const out = [], cm = M.monthOf(t), left = M.toAssign(s, t), cats = M.categories(s, t, cm), w = M.payWindow(s, t);
    const add = (icon, cls, text, sub, go) => out.push(`<button class="item" ${go}>${tile(icon, cls)}<span class="grow"><b>${text}</b>${sub ? `<br><span class="soft small">${sub}</span>` : ''}</span>${chev}</button>`);
    if (left) add('assign', left > 0 ? 'hot' : 'warn', left > 0 ? `${fmt(left)} left to assign` : `You assigned ${fmt(-left)} too much`, left > 0 ? 'Give it a job before you spend it' : 'Move money back from a category', 'data-do="go" data-id="budget"');
    s.categories.filter(live).filter(k => M.at(cats, k.id, cm).available < 0).forEach(k => add('alert', 'warn', `${esc(k.name)} is over by ${fmt(-M.at(cats, k.id, cm).available)}`, 'Pick a category to cover it', `data-do="over" data-id="${esc(k.id)}"`));
    s.accounts.filter(a => live(a) && a.type === 'card').forEach(a => { const b = M.cardBill(s, a, t), n = M.daysBetween(t, b.due); if (b.billLeft > 0 && n <= 10) add('card', n < 0 ? 'warn' : 'hot', `${fmt(b.billLeft)} card bill`, `${esc(a.name)}, ${n < 0 ? 'was due' : 'due'} ${dt(b.due)}`, `data-do="account" data-id="${esc(a.id)}"`); });
    const due = s.accounts.filter(a => live(a) && !((lastCheck(s, a.id) || {}).date >= w.last));
    if (due.length && s.transactions.length) add('scale', '', 'Check your balances', due.length === s.accounts.filter(live).length ? 'Not checked since your last payday' : `${due.length} of ${s.accounts.filter(live).length} accounts left`, 'data-do="reconcile"');
    return out.length ? `<div class="card">${out.join('')}</div>` : '';
  }
  const owes = p => (p.owesMe ? `<span class="green">+${fmt(p.owesMe)}</span>` : '') + (p.owesMe && p.iOwe ? '<br>' : '') + (p.iOwe ? `<span class="red">−${fmt(p.iOwe)}</span>` : '');
  function home() {
    const s = S.state(), t = today(), safe = M.safeToSpend(s, t), ppl = M.people(s, t), days = M.daysBetween(t, safe.until), recent = s.transactions.filter(x => x.date).sort(byDate).slice(0, 4);
    const bad = S.error && ['bad_pass', 'locked', 'not_script', 'no_passcode'].includes(S.error.code);
    return `<header class="hero"><div class="row top"><button class="grow ${S.error ? 'bad' : ''}" style="min-height:44px" data-do="${bad ? 'reconnect' : 'sync'}">${esc(syncLine())}</button><button class="round" data-do="hide" aria-pressed="${S.hide}" aria-label="${S.hide ? 'Show amounts' : 'Hide amounts'}">${svg(S.hide ? 'off' : 'eye')}</button></div>
      <button class="safe" data-do="why"><span>Safe to spend</span><b>${hero(safe.amount)}</b><span>${safe.amount > 0 && days > 1 ? `About ${fmt(Math.floor(safe.amount / days / 100) * 100)} a day until ${dt(safe.until)}` : `Until ${dt(safe.until, { weekday: 'long', month: 'short', day: 'numeric' })}`}</span></button>${track(s, t)}</header>
      <div class="under">${todo(s, t)}
      <section><div class="row"><h2>IOUs</h2><button class="link" data-do="page" data-id="ious">See all</button></div><div class="card"><div class="pair"><div><span class="soft small">Owed to you</span><b>${fmt(ppl.owesMe)}</b></div><div><span class="soft small">You owe</span><b>${fmt(ppl.iOwe)}</b></div></div>
        <div class="faces"><button data-do="iou-new"><span class="ic pp hot">${svg('plus')}</span><span>Add</span></button>${ppl.list.map(p => `<button data-do="person" data-id="${esc(p.name)}">${face(p.name)}<span class="clip">${esc(p.name)}</span><span class="num">${owes(p)}</span></button>`).join('')}</div></div></section>
      <section><div class="row"><h2>Accounts</h2><button class="link" data-do="page" data-id="accounts">See all</button></div><div class="card">${acctRows(s, t)}</div></section>
      <section><div class="row"><h2>Recent</h2><button class="link" data-do="go" data-id="activity">See all</button></div><div class="card">${recent.map(x => txRow(s, x, true)).join('') || '<p class="empty">Tap the plus button to log your first transaction.</p>'}</div></section></div>`;
  }
  function acctRows(s, t) {
    const bal = M.balances(s, t);
    return s.accounts.filter(live).map(a => {
      let sub = ''; if (a.type === 'card') { const b = M.cardBill(s, a, t); sub = b.billLeft > 0 ? `${fmt(b.billLeft)} due ${dt(b.due)}` : `Closes ${dt(b.nextClose)}`; }
      return `<button class="item" data-do="account" data-id="${esc(a.id)}">${tile(a.type)}<span class="grow"><b class="clip">${esc(a.name)}</b>${sub ? `<span class="soft small">${sub}</span>` : ''}</span><span class="num">${fmt(bal[a.id])}</span></button>`;
    }).join('');
  }
  function why() {
    const x = M.safeToSpend(S.state(), today()), line = (a, sub, v) => `<div class="item flat"><span class="grow"><b>${a}</b>${sub ? `<br><span class="soft small">${sub}</span>` : ''}</span><span class="num">${v}</span></div>`;
    show('Safe to spend', `<p class="big">${fmt(x.amount)}</p><p class="soft" style="margin-top:4px">Until ${dt(x.until, { weekday: 'long', month: 'long', day: 'numeric' })}</p><div class="card" style="margin-top:18px">${line('Cash', 'Everything in your accounts', fmt(x.cash))}${line('Card debt', 'All of it, billed or not', fmt(-x.cardDebt))}${x.iOwe ? line('You owe people', '', fmt(-x.iOwe)) : ''}${line('Bills', 'Set aside, or due before payday', fmt(-x.bills))}${line('Savings', '', fmt(-x.savings))}${x.later ? line('Later months', 'Already assigned ahead', fmt(-x.later)) : ''}</div>`, 'half');
  }

  /* ---------- Budget ---------- */
  const monthHead = (max, short) => `<div class="row"><h1>${short || dt(month + '-01', month.slice(0, 4) === today().slice(0, 4) ? { month: 'long' } : { month: 'short', year: 'numeric' })}</h1><div class="arrows"><button data-do="month" data-id="-1" aria-label="Previous month">${svg('left')}</button><button data-do="month" data-id="1" aria-label="Next month"${month >= max ? ' disabled' : ''}>${svg('right')}</button></div></div>`;
  function budget() {
    const s = S.state(), t = today(), cm = M.monthOf(t), cats = M.categories(s, t, month), left = M.toAssign(s, t), past = month < cm;
    return `<div class="page">${monthHead(M.addMonths(cm, 1))}<div class="card" style="padding:18px"><div class="row"><div><span class="soft small">${left < 0 ? 'Assigned too much' : 'Left to assign'}</span><p class="big ${left < 0 ? 'red' : ''}">${fmt(left)}</p></div>${past ? '' : '<button class="btn slim" data-do="auto">Auto-assign</button>'}</div>${past ? '<p class="soft small" style="margin-top:6px">This month is closed.</p>' : ''}</div>
      ${groups(s).map(g => `<section><div class="row"><h2>${esc(g.name)}</h2><span class="soft num">${fmt(g.items.reduce((a, k) => a + M.at(cats, k.id, month).available, 0))}</span></div><div class="card">${g.items.map(k => catRow(k, M.at(cats, k.id, month), past)).join('')}</div></section>`).join('')}
      <button class="btn alt" data-do="cat-edit" data-id="">Add category</button></div>`;
  }
  /* One line and one bar. A caption shows only when the category needs you. */
  function catRow(k, n, past) {
    const tg = M.c(k.target), have = n.carry + n.assigned, short = tg - (k.kind === 'save' ? n.assigned : have), over = n.available < 0;
    const fill = over ? 100 : k.kind === 'save' ? (tg ? n.assigned / tg * 100 : 0) : have > 0 ? n.available / have * 100 : 0;
    const cap = past ? '' : over ? '<span class="red small">Needs cover</span>' : tg && short > 0 ? `<span class="soft small">${fmt(short)} to target</span>` : '';
    return `<button class="item" data-do="cat" data-id="${esc(k.id)}">${tile(look(k.name))}<span class="grow"><span class="row"><b class="clip">${esc(k.name)}</b><span class="num ${over ? 'red' : ''}">${fmt(n.available)}</span></span>${cap}<span class="bar4 ${over ? 'over' : ''}"><i style="width:${Math.max(0, Math.min(100, fill))}%"></i></span></span></button>`;
  }

  /* ---------- Activity ---------- */
  function txRow(s, t, dated) {
    const inn = ['income', 'refund', 'repay_in', 'borrow'].includes(t.type) || t.type === 'adjust' && t.amount > 0, a = Math.abs(M.c(t.amount)), iou = s.ious.find(i => i.id === t.iou_id), link = s.ious.filter(i => i.txn_id === t.id), cat = nameOf(s.categories, t.category_id);
    const title = t.merchant || (iou ? iou.person : '') || TYPES[t.type] || t.type;
    const sub = dated ? dt(t.date) : t.type === 'transfer' ? `${nameOf(s.accounts, t.account_id)} to ${nameOf(s.accounts, t.to_account_id)}` : t.type === 'friend_paid' ? `${link[0] ? link[0].person : 'A friend'} paid` : t.type === 'expense' && link.length ? `Shared with ${link.map(i => i.person).join(', ')}` : cat || (t.type === 'expense' ? 'No category' : TYPES[t.type]);
    const icon = t.type === 'transfer' ? 'move' : t.type === 'income' ? 'income' : ['repay_in', 'repay_out', 'borrow'].includes(t.type) ? 'iou' : t.type === 'adjust' ? 'scale' : look(cat);
    return `<button class="item" data-do="edit" data-id="${esc(t.id)}">${tile(icon)}<span class="grow"><b class="clip">${esc(title)}</b><span class="soft small clip">${esc(sub)}</span></span><span class="num ${inn ? 'green' : ''}">${inn ? '+' : t.type === 'transfer' ? '' : S.hide ? '' : '−'}${fmt(a)}</span></button>`;
  }
  function results() {
    const s = S.state(), k = q.trim().toLowerCase();
    const all = s.transactions.filter(t => t.date && (!acctFilter || t.account_id === acctFilter || t.to_account_id === acctFilter) &&
      (!k || [t.merchant, t.note, t.reference, t.amount, nameOf(s.categories, t.category_id), ...s.ious.filter(i => i.txn_id === t.id || i.id === t.iou_id).map(i => i.person)].join(' ').toLowerCase().includes(k))).sort(byDate);
    let day = '', out = '';
    all.slice(0, shown).forEach(t => { if (t.date !== day) { out += (day ? '</div>' : '') + `<p class="day">${t.date === today() ? 'Today' : t.date === M.addDays(today(), -1) ? 'Yesterday' : dt(t.date, { weekday: 'long', month: 'short', day: 'numeric' })}</p><div class="card">`; day = t.date; } out += txRow(s, t); });
    return (out ? out + '</div>' : `<p class="empty">${k || acctFilter ? 'Nothing matches.' : 'Tap the plus button to log your first transaction.'}</p>`) + (all.length > shown ? '<button class="btn alt" data-do="more">Show more</button>' : '');
  }
  const activity = () => `<div class="page"><div class="row"><h1>Activity</h1></div><div class="searchbar"><input id="q" type="search" placeholder="Search" aria-label="Search" value="${esc(q)}"><select id="af" aria-label="Account">${acctOpts(S.state(), acctFilter, 'All accounts')}</select></div><div id="results">${results()}</div></div>`;

  /* ---------- Accounts: balances by month, and checking them against your banks ---------- */
  function accounts() {
    const s = S.state(), t = today(), cm = M.monthOf(t), list = s.accounts.filter(live), first = list.map(a => M.monthOf(a.opening_date || t)).sort()[0] || cm, ms = [];
    for (let i = 5; i >= 0; i--) { const m = M.addMonths(cm, -i); if (m >= first) ms.push(m); }
    if (!ms.includes(pick)) pick = cm;
    const end = m => m === cm ? t : M.dayIn(m, 31), bal = m => M.balances(s, end(m)), sum = b => list.reduce((a, x) => a + b[x.id], 0), tot = ms.map(m => sum(bal(m))), max = Math.max(1, ...tot.map(Math.abs));
    const now = bal(pick), prevM = M.addMonths(pick, -1), prev = prevM >= first ? bal(prevM) : null, total = sum(now), diff = prev ? total - sum(prev) : 0;
    const change = n => n ? `<span class="${n > 0 ? 'green' : 'red'}">${n > 0 ? '+' : ''}${whole(n)}</span>` : 'No change', short = m => dt(m + '-01', { month: 'short' });
    return `<div class="page"><div class="row"><h1>Accounts</h1><button class="btn slim" data-do="reconcile">Check balances</button></div>
      <div class="card" style="padding:18px"><span class="soft small">${pick === cm ? 'Total now, minus card debt' : `Total at the end of ${dt(pick + '-01', { month: 'long' })}`}</span><p class="big">${fmt(total)}</p>${prev ? `<p class="small soft">${change(diff)} from ${short(prevM)}</p>` : ''}
      ${ms.length > 1 ? `<div class="months" role="group" aria-label="Month">${ms.map((m, i) => `<button data-do="pick" data-id="${m}" aria-pressed="${m === pick}" aria-label="${mName(m)}, ${fmt(tot[i])}"><i style="height:${S.hide ? 40 : Math.max(4, Math.abs(tot[i]) / max * 100)}px${tot[i] < 0 ? ';background:var(--red)' : ''}"></i>${m === cm ? 'Now' : short(m)}</button>`).join('')}</div>` : ''}</div>
      <section><div class="row"><h2>${pick === cm ? 'By account' : `By account, end of ${short(pick)}`}</h2><button class="link" data-do="acct-edit" data-id="">Add</button></div><div class="card">${list.map(a => {
        const none = a.opening_date && a.opening_date > end(pick), k = lastCheck(s, a.id), had = prev && !(a.opening_date > end(prevM));
        const sub = pick === cm ? (k ? (k.gap ? `<span class="red">Off by ${fmt(M.c(k.gap))}</span> on ${dt(k.date)}` : `Matched ${dt(k.date)}`) : 'Not checked yet') : had ? `${change(now[a.id] - prev[a.id])} from ${short(prevM)}` : '';
        return `<button class="item" data-do="account" data-id="${esc(a.id)}">${tile(a.type)}<span class="grow"><b class="clip">${esc(a.name)}</b><span class="soft small">${sub}</span></span><span class="num">${none ? 'Not open' : fmt(now[a.id])}</span></button>`;
      }).join('')}</div></section></div>`;
  }
  function reconcile() {
    const s = S.state(), b = M.balances(s, today()); Sh = { b };
    show('Check balances', `<p class="soft">Open each bank app and type what it shows. Skip any account you like.</p><form data-form="reconcile">${s.accounts.filter(live).map(a => { const card = a.type === 'card'; return `<div class="set" data-acct="${esc(a.id)}"><div class="item flat">${tile(a.type)}<span class="grow"><b class="clip">${esc(a.name)}</b><span class="soft small">App shows ${card ? fmt(-b[a.id]) + ' owed' : fmt(b[a.id])}</span></span></div>${field(card ? 'You owe' : 'Bank shows', `<input name="${esc(a.id)}" data-rec="${esc(a.id)}" inputmode="decimal" placeholder="0" autocomplete="off">`)}<div class="res" style="padding:0 16px"></div></div>`; }).join('')}<p class="err" id="err" role="alert"></p><div class="foot"><button class="btn">Save checks</button></div></form>`, 'full');
  }
  const recGap = (a, v) => M.c(a.type === 'card' ? -v : v) - Sh.b[a.id];
  function recLine(el) {
    const a = S.state().accounts.find(x => x.id === el.dataset.rec), v = num(el.value), out = el.closest('.set').querySelector('.res'); if (!el.value.trim() || isNaN(v)) { out.innerHTML = ''; return; }
    const g = recGap(a, v), was = out.querySelector('select'), keep = was ? was.value : 'look';
    out.innerHTML = g ? `<p class="small" style="padding-bottom:4px"><b class="red">${fmt(Math.abs(g))} ${g < 0 ? 'less' : 'more'} than the app.</b> ${g < 0 ? 'Look for a missed payment, fee or transfer.' : 'Look for missed income, a refund or interest.'}</p><label class="f" style="padding:0"><span>Then</span><select name="fix:${esc(a.id)}">${options([['look', 'I will look for it'], ['fix', 'Fix the balance']], keep)}</select></label>` : '<p class="green small" style="padding-bottom:14px"><b>Matches</b></p>';
  }

  /* ---------- IOUs ---------- */
  function iousPage() {
    const s = S.state(), all = M.ious(s, today()), ppl = M.people(s, today()), done = all.filter(i => !i.left).sort(byDate).slice(0, 12);
    return `<div class="page"><div class="row"><h1>IOUs</h1><button class="btn slim" data-do="iou-new">Add IOU</button></div><div class="card pair"><div><span class="soft small">Owed to you</span><b>${fmt(ppl.owesMe)}</b></div><div><span class="soft small">You owe</span><b>${fmt(ppl.iOwe)}</b></div></div>
      <section><div class="row"><h2>Open</h2></div><div class="card">${ppl.list.map(p => `<button class="item" data-do="person" data-id="${esc(p.name)}">${face(p.name)}<span class="grow"><b class="clip">${esc(p.name)}</b><span class="soft small clip">${esc(p.items.map(i => i.note).filter(Boolean).join(', ') || (p.items.length > 1 ? p.items.length + ' IOUs' : dt(p.items[0].date)))}</span></span><span class="num">${owes(p)}</span></button>`).join('') || '<p class="empty">No open IOUs.</p>'}</div></section>
      ${done.length ? `<section><div class="row"><h2>Settled</h2></div><div class="card">${done.map(i => `<div class="item">${face(i.person)}<span class="grow"><b class="clip">${esc(i.person)}</b><span class="soft small">${esc([i.note, dt(i.date)].filter(Boolean).join(', '))}</span></span><span class="num soft">${i.forgiven ? 'Written off' : fmt(i.total)}</span></div>`).join('')}</div></section>` : ''}</div>`;
  }

  /* ---------- Reports: money in and out only ---------- */
  function reports() {
    const s = S.state(), t = today(), cm = M.monthOf(t); if (month > cm) month = cm;
    const r = M.monthReport(s, month, t), rows = Object.entries(r.by).sort((a, b) => b[1] - a[1]), max = Math.max(1, ...rows.map(x => x[1]));
    return `<div class="page">${monthHead(cm)}<div class="card" style="padding:18px"><span class="soft small">${r.kept < 0 ? 'You spent more than you earned' : 'You kept'}</span><p class="big ${r.kept < 0 ? 'red' : ''}">${fmt(r.kept)}</p><div class="pair" style="padding:16px 0 0"><div><span class="soft small">Income</span><b>${whole(r.income)}</b></div><div><span class="soft small">Spent</span><b>${whole(r.spent)}</b></div></div></div>
      <section><div class="row"><h2>Where it went</h2></div><div class="card">${rows.map(([id, v]) => { const n = nameOf(s.categories, id) || 'No category'; return `<button class="item" data-do="spent" data-id="${esc(id)}">${tile(look(n))}<span class="grow"><span class="row"><b class="clip">${esc(n)}</b><span class="num">${fmt(v)}</span></span><span class="bar4"><i style="width:${Math.max(0, v / max * 100)}%"></i></span></span></button>`; }).join('') || '<p class="empty">No spending this month.</p>'}</div></section>
      <p class="soft small" style="margin:14px 4px 0">Shared bills count your share only. Transfers and repayments stay out.${r.fixes ? ` Balance fixes: ${fmt(r.fixes)}.` : ''}</p></div>`;
  }
  const catTx = (s, id, m) => s.transactions.filter(x => x.date && M.monthOf(x.date) === m && (x.category_id || '') === id && ['expense', 'refund', 'friend_paid', 'repay_in'].includes(x.type)).sort(byDate);
  function spent(id) { const s = S.state(), r = M.monthReport(s, month, today()); show(nameOf(s.categories, id) || 'No category', `<p class="big">${fmt(r.by[id] || 0)}</p><p class="soft">Spent in ${mName(month)}</p><div class="card" style="margin-top:18px">${catTx(s, id, month).map(x => txRow(s, x, true)).join('')}</div>`, 'half'); }

  /* ---------- Setup ---------- */
  function setup() {
    const s = S.state(), u = (S.cfg || {}).url || '';
    return `<div class="page"><div class="row"><h1>Setup</h1></div>
      <section style="margin-top:0"><h2 style="padding:0 4px">Google Sheet</h2><div class="set"><div class="item flat">${tile('plug', S.error ? 'warn' : 'hot')}<span class="grow"><b>${S.demo ? 'Not connected' : S.error ? 'Connection problem' : 'Connected'}</b><br><span class="soft small">${S.demo ? 'You are using sample data' : esc(syncLine()) + (S.queue.length ? `. ${S.queue.length} changes waiting` : '')}</span></span></div>${u ? `<div class="f"><span>App address</span><span class="grow clip soft" style="text-align:right;max-width:none">${esc(u.replace(/^https:\/\/script\.google\.com\/macros\/s\//, '').replace(/^(.{6}).*(.{9})$/, '$1…$2'))}</span></div>` : ''}<div class="f"><button class="link grow" data-do="reconnect">${S.demo ? 'Connect your sheet' : 'Change address or passcode'}</button>${S.demo ? '' : '<button class="link" data-do="sync">Update now</button>'}</div></div></section>
      <section><h2 style="padding:0 4px">Gemini key</h2><form data-form="key" class="set"><div class="item flat">${tile('key', S.info.gemini ? 'hot' : '')}<span class="grow"><b>${S.info.gemini ? 'Key saved' : 'No key yet'}</b><br><span class="soft small">${S.info.gemini ? 'Paste a new one to replace it' : 'Screenshots need a free key from aistudio.google.com/apikey'}</span></span></div>${field('New key', '<input name="key" type="password" autocomplete="off" placeholder="Paste here">')}<div style="padding:4px 16px 16px"><p class="soft small">The key goes to your Google script. This phone doesn't keep it, and the app can't read it back.</p><p class="err" role="alert"></p><button class="btn" style="margin-top:12px">Test and save key</button></div></form></section>
      <section><h2 style="padding:0 4px">Paydays</h2><form data-form="pay" class="set">${field('Days', `<input name="days" autocomplete="off" value="${esc(s.settings.pay_days || '12,27')}">`)}${field('On a weekend', `<select name="rule">${options([['friday', 'Friday before'], ['monday', 'Monday after'], ['same', 'Same day']], s.settings.weekend_rule || 'friday')}</select>`)}<div style="padding:4px 16px 16px"><p class="err" role="alert"></p><button class="btn alt" style="margin-top:8px">Save paydays</button></div></form></section>
      <section><button class="btn ${S.demo ? 'alt' : 'del'}" data-do="off">${S.demo ? 'Leave sample data' : 'Disconnect this phone'}</button>${S.info.version ? `<p class="soft small" style="text-align:center;margin-top:8px">Script version ${esc(S.info.version)}</p>` : ''}</section></div>`;
  }
  function welcome() {
    return `<div class="welcome"><h1>Connect your money sheet</h1><p class="soft" style="margin-top:10px">The setup guide gives you the address and passcode.</p><form data-form="connect"><div class="set" style="margin-top:26px">${field('App address', `<input name="url" type="url" autocomplete="off" autocapitalize="off" placeholder="Ends in /exec" value="${esc((S.cfg || {}).url)}" required>`)}${field('Passcode', '<input name="pass" type="password" autocomplete="current-password" required>')}</div>
      <details><summary>Add a Gemini key now, optional</summary><div class="set">${field('Gemini key', '<input name="key" type="password" autocomplete="off" placeholder="For screenshots">')}</div></details><p class="err" id="err" role="alert"></p><button class="btn">Connect</button></form><button class="btn alt" style="margin-top:10px" data-do="demo">Try sample data</button>${S.cfg && S.data ? '<button class="btn alt" style="margin-top:10px" data-do="back">Go back</button>' : ''}</div>`;
  }

  /* ---------- Frame ---------- */
  const PAGES = { home, budget, activity, accounts, reports, ious: iousPage, setup };
  const NAV = [['home', 'Home', 'home'], ['budget', 'Budget', 'budget'], ['log', 'Log', 'plus'], ['activity', 'Activity', 'list'], ['more', 'More', 'more']];
  function render() {
    const ready = S.data && (S.cfg || S.demo) && !render.connect; nav.hidden = !ready; nav.className = 'glass' + (nav.classList.contains('min') ? ' min' : '');
    $('meta[name=theme-color]').content = ready && tab === 'home' ? '#0A3238' : getComputedStyle(document.body).backgroundColor;
    if (!ready) { if (!main.querySelector('[data-form=connect]')) main.innerHTML = welcome(); return; }
    const f = document.activeElement, typing = f && main.contains(f) && f.matches('input, select');
    if (typing && f.id === 'q') $('#results').innerHTML = results(); else if (!(typing && tab === 'setup')) main.innerHTML = PAGES[tab]();
    const on = Math.max(0, NAV.findIndex(n => n[0] === tab)), i = NAV.some(n => n[0] === tab) ? on : 4;
    if (!nav.firstChild) nav.innerHTML = '<i class="lens"></i>' + NAV.map(([id, n, k]) => id === 'log' ? `<button class="log" data-do="log" aria-label="Log a transaction"><i>${svg(k)}</i></button>` : `<button data-do="${id === 'more' ? 'menu' : 'go'}" data-id="${id}">${svg(k)}<span class="lab">${n}</span></button>`).join('');
    nav.style.setProperty('--i', i); nav.querySelectorAll('button').forEach((b, k) => k === i ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  }
  let lastY = 0; addEventListener('scroll', () => { const y = Math.max(0, scrollY); if (Math.abs(y - lastY) < 8) return; nav.classList.toggle('min', y > lastY && y > 80); lastY = y; }, { passive: true });

  /* ---------- Swipe sheets: open half way, swipe up for the rest, swipe down to close ---------- */
  let back = null, y = 0, H = 0, stop = 0, timer = 0;
  const move = v => { y = v; sheet.style.transform = `translateY(${v}px)`; };
  function snap(v) { stop = v; sheet.classList.remove('drag'); sheet.classList.toggle('half', v > 0); const g = sheet.querySelector('.grab'); if (g) g.setAttribute('aria-label', v > 0 ? 'Show more' : 'Close'); move(v); }
  function show(title, html, size) {
    const fresh = sheet.hidden || sheet.classList.contains('gone'), was = sheet.querySelector('.body'), top = was && !fresh && sheet.dataset.t === title ? was.scrollTop : 0;
    clearTimeout(timer); if (fresh) back = document.activeElement;
    sheet.dataset.t = title; sheet.setAttribute('aria-label', title); sheet.hidden = scrim.hidden = false; sheet.classList.remove('gone'); document.body.style.overflow = 'hidden'; main.inert = nav.inert = true;
    sheet.innerHTML = `<button class="grab" data-do="grab"></button><div class="row head"><h1 class="clip">${esc(title)}</h1><button class="ghost" data-do="close" aria-label="Close">${svg('x')}</button></div><div class="body">${html}</div>`;
    H = sheet.offsetHeight; const half = Math.round(H - innerHeight * .6), to = size === 'half' && half > 60 ? half : 0; sheet.dataset.half = to || '';
    if (fresh) { sheet.classList.add('drag'); move(H); sheet.offsetHeight; scrim.classList.add('on'); sheet.focus({ preventScroll: true }); snap(to); } else { snap(size === 'half' && stop > 0 ? to : 0); sheet.querySelector('.body').scrollTop = top; }
  }
  function close() {
    F = Sh = null; document.body.style.overflow = ''; main.inert = nav.inert = false; sheet.classList.remove('drag'); sheet.classList.add('gone'); scrim.classList.remove('on'); move(H || innerHeight); if (back && back.isConnected) back.focus({ preventScroll: true });
    clearTimeout(timer); timer = setTimeout(() => { sheet.hidden = scrim.hidden = true; sheet.innerHTML = ''; }, 330); render();
  }
  let drag = null;
  const begin = (e, yy) => { if (sheet.classList.contains('gone')) return; drag = { y0: yy, from: y, on: false, last: yy, t: e.timeStamp, v: 0, body: e.target.closest('.body') }; };
  function during(e, yy) {
    if (!drag) return; const d = yy - drag.y0, b = drag.body;
    if (!drag.on) { if (Math.abs(d) < 6) return; if (b && stop === 0 && (b.scrollTop > 0 || d < 0)) { drag = null; return; } drag.on = true; drag.y0 = yy; sheet.classList.add('drag'); }
    if (e.cancelable) e.preventDefault(); const dt2 = Math.max(1, e.timeStamp - drag.t); drag.v = .6 * (yy - drag.last) / dt2 + .4 * drag.v; drag.last = yy; drag.t = e.timeStamp;
    const v = drag.from + yy - drag.y0; move(v < 0 ? v / 6 : v);
  }
  function finish() { if (!drag) return; const g = drag; drag = null; if (!g.on) return; swallow = true; setTimeout(() => { swallow = false; }, 60); const to = y + g.v * 180, stops = [0, ...(sheet.dataset.half ? [+sheet.dataset.half] : []), H], best = stops.reduce((a, b) => Math.abs(b - to) < Math.abs(a - to) ? b : a); best === H ? close() : snap(best); }
  let swallow = false;
  sheet.addEventListener('touchstart', e => { if (e.touches.length === 1) begin(e, e.touches[0].clientY); }, { passive: true });
  sheet.addEventListener('touchmove', e => during(e, e.touches[0].clientY), { passive: false });
  sheet.addEventListener('touchend', finish); sheet.addEventListener('touchcancel', finish);
  sheet.addEventListener('mousedown', e => { if (e.target.closest('.grab, .head') && !e.target.closest('.ghost')) begin(e, e.clientY); }); addEventListener('mousemove', e => { if (drag) during(e, e.clientY); }); addEventListener('mouseup', finish);
  sheet.addEventListener('focusin', e => { if (stop > 0 && e.target.matches('input, select')) snap(0); });
  const fail = t => { const e = $('#sheet #err') || $('#err'); if (e) { e.textContent = t; if (t) e.scrollIntoView({ block: 'center' }); } return false; };

  function menu() {
    const s = S.state(), t = today(), p = M.people(s, t), b = M.balances(s, t), item = (id, icon, n, sub) => `<button data-do="page" data-id="${id}">${svg(icon)}<span>${n}<small>${sub}</small></span></button>`;
    show('More', `<div class="menu">${item('accounts', 'bank', 'Accounts', whole(s.accounts.filter(live).reduce((a, x) => a + b[x.id], 0)) + ' total')}${item('ious', 'iou', 'IOUs', p.list.length ? `${p.list.length} open` : 'None open')}${item('reports', 'chart', 'Reports', 'Income and spending')}<button data-do="reconcile">${svg('scale')}<span>Check balances<small>Match your banks</small></span></button>${item('setup', 'setup', 'Setup', 'Sheet, keys, paydays')}<button data-do="hide">${svg(S.hide ? 'eye' : 'off')}<span>${S.hide ? 'Show amounts' : 'Hide amounts'}<small>Across the app</small></span></button></div>`);
  }

  /* ---------- Log form ---------- */
  function startLog(t) {
    const s = S.state();
    if (t) {
      const link = s.ious.filter(i => i.txn_id === t.id);
      F = { ...t, edit: true, link, person: link[0] ? link[0].person : '', splits: t.type === 'expense' ? link.map(i => ({ id: i.id, person: i.person, amount: i.amount })) : [], unsure: [] };
    } else F = { id: uid('tx'), type: 'expense', date: today(), amount: '', account_id: '', to_account_id: '', category_id: '', merchant: '', note: '', reference: '', iou_id: '', source: 'manual', splits: [], person: '', unsure: [], link: [] };
    logForm();
  }
  const FIXED = ['repay_in', 'repay_out', 'borrow', 'adjust'];
  const wide = v => Math.max(1.3, String(v).length * .62 + .75) + 'em';
  function logForm(msg) {
    const s = S.state(), T = F.type, fixed = FIXED.includes(T), locked = fixed || F.edit && F.link.length > 0, u = k => F.unsure.includes(k) ? 'check' : '', friend = T === 'friend_paid';
    const names = [...new Set(s.ious.map(i => i.person))], others = F.splits.reduce((a, x) => a + (num(x.amount) || 0), 0), open = sheet.querySelector('details') ? sheet.querySelector('details').open : !!(F.reference || F.note) && F.edit;
    const kind = friend ? 'expense' : T, who = { transfer: 'From', income: 'Into', refund: 'Back into', repay_in: 'Into', borrow: 'Into' }[T] || 'Paid with';
    show(F.edit ? 'Edit' : 'Log', `<form data-form="log">${locked ? `<p class="soft">${TYPES[T]}</p>` : `<div class="seg" role="group" aria-label="Type">${['expense', 'income', 'transfer', 'refund'].map(k => `<button type="button" data-do="type" data-id="${k}" aria-pressed="${k === kind}">${TYPES[k]}</button>`).join('')}</div>`}
      <label class="amount ${u('amount')}"><span>₱</span><input data-f="amount" aria-label="Amount" inputmode="decimal" placeholder="0" autocomplete="off" style="width:${wide(F.amount)}" value="${esc(F.amount)}"></label>
      ${F.edit ? '' : `<div class="center"><label class="btn alt slim" style="cursor:pointer;position:relative">${svg('shot')}<span id="scan">Fill from a screenshot</span><input id="file" type="file" accept="image/*" style="position:absolute;inset:0;opacity:0;min-height:0;height:100%;font-size:0"></label></div>`}
      ${msg ? `<p class="note">${esc(msg)}</p>` : ''}
      <div class="set">${field(who, `<select data-f="account_id">${acctOpts(s, friend ? FRIEND : F.account_id, friend ? undefined : NONE, T === 'expense' && !locked || friend ? [[FRIEND, 'A friend paid']] : [])}</select>`, u('account_id'))}
      ${friend ? field('Who paid', `<input data-f="person" list="names" placeholder="Name" autocomplete="off" value="${esc(F.person)}">`) : ''}${T === 'transfer' ? field('To', `<select data-f="to_account_id">${acctOpts(s, F.to_account_id, NONE)}</select>`, u('to_account_id')) : ''}
      ${['expense', 'refund', 'friend_paid'].includes(T) ? field('Category', `<select data-f="category_id">${catOpts(s, F.category_id, NONE)}</select>`, u('category_id')) : ''}
      ${fixed ? '' : field(T === 'transfer' ? 'Label' : T === 'income' ? 'From' : 'Merchant', `<input data-f="merchant" placeholder="Optional" autocomplete="off" value="${esc(F.merchant)}">`, u('merchant'))}${field('Date', `<input data-f="date" type="date" max="${today()}" value="${esc(F.date)}">`, u('date'))}</div>
      ${T === 'expense' ? `<div class="set">${F.splits.map((x, i) => `<div class="f"><input style="text-align:left" data-split="${i}" data-k="person" list="names" placeholder="Name" aria-label="Name" autocomplete="off" value="${esc(x.person)}"><input data-split="${i}" data-k="amount" inputmode="decimal" placeholder="Owes you" aria-label="Share" autocomplete="off" value="${esc(x.amount)}"><button type="button" style="width:44px;height:44px;display:grid;place-items:center;margin-right:-12px" data-do="split-del" data-id="${i}" aria-label="Remove">${svg('x')}</button></div>`).join('')}
        <div class="f"><button type="button" class="link grow" data-do="split-add">${svg('adduser')} ${F.splits.length ? 'Add another' : 'Split with a friend'}</button>${F.splits.length ? '<button type="button" class="link" data-do="split-even">Split evenly</button>' : ''}</div></div>${F.splits.length ? `<p class="soft small" id="mine" style="margin:8px 4px 0">Your share: ${plain(M.c((num(F.amount) || 0) - others))}</p>` : ''}` : ''}
      ${fixed ? '' : `<details${open || u('reference') ? ' open' : ''}><summary>Reference and note</summary><div class="set">${field('Reference', `<input data-f="reference" autocomplete="off" value="${esc(F.reference)}">`, u('reference'))}${field('Note', `<input data-f="note" autocomplete="off" value="${esc(F.note)}">`)}</div></details>`}
      <datalist id="names">${names.map(n => `<option value="${esc(n)}">`).join('')}</datalist><div id="match">${matchBox(s)}</div><p class="err" id="err" role="alert"></p>
      ${F.edit ? '<button type="button" class="btn del" data-do="tx-del">Delete</button>' : ''}<div class="foot"><button class="btn" id="save">${saveLabel(s)}</button></div></form>`, 'full');
  }
  const draft = () => ({ ...F, amount: num(F.amount) || 0 });
  const matches = s => FIXED.includes(F.type) || F.type === 'friend_paid' || !num(F.amount) ? { dupes: [], pairs: [] } : M.findMatches(s, draft());
  const saveLabel = s => F.edit ? 'Save changes' : matches(s).dupes.length ? 'Save anyway' : 'Save';
  function matchBox(s) {
    const m = matches(s), say = t => `${esc(t.merchant || TYPES[t.type])}, ${fmt(M.c(t.amount))}, ${dt(t.date)}`;
    if (m.dupes.length && !F.edit) return `<p class="note"><b>You may have logged this already.</b><br>${say(m.dupes[0])}</p>`;
    if (m.pairs.length && !F.edit) return `<div class="note"><b>This looks like the other half of a transfer.</b><br>${say(m.pairs[0])}<button type="button" class="btn" style="margin-top:10px" data-do="merge" data-id="${esc(m.pairs[0].id)}">Turn both into one transfer</button></div>`;
    return '';
  }
  function txRowOut(o) { const r = {}; ['id', 'date', 'type', 'amount', 'account_id', 'to_account_id', 'category_id', 'merchant', 'note', 'reference', 'iou_id', 'source'].forEach(k => { r[k] = o[k] === undefined ? '' : o[k]; }); return r; }
  function dateOk(s, date, ids) {
    if (!/^\d{4}-\d\d-\d\d$/.test(date)) return fail('Pick a date.');
    if (date > today()) return fail('That date is in the future. Log it once it happens.');
    const a = s.accounts.find(x => ids.includes(x.id) && x.opening_date && x.opening_date > date);
    if (a) return fail(`${a.name} starts on ${dt(a.opening_date)}. Its opening balance already includes this.`);
    return true;
  }
  function saveLog() {
    const s = S.state(), t = F.type, amount = num(F.amount);
    if (!amount || amount < 0 && t !== 'adjust') return fail('Enter an amount above zero.');
    if (t !== 'friend_paid' && !F.account_id) return fail('Pick an account.');
    if (t === 'transfer' && (!F.to_account_id || F.to_account_id === F.account_id)) return fail('Pick two different accounts.');
    if (['expense', 'refund', 'friend_paid'].includes(t) && !F.category_id) return fail('Pick a category.');
    if (!dateOk(s, F.date, [t === 'friend_paid' ? '' : F.account_id, t === 'transfer' ? F.to_account_id : ''])) return;
    const row = txRowOut({ ...F, amount }), ops = [], st = M.ious(s, today());
    if (t === 'friend_paid') row.account_id = '';
    if (t !== 'transfer') row.to_account_id = '';
    if (['income', 'transfer', 'borrow', 'adjust'].includes(t)) row.category_id = '';
    ops.push(put('transactions', row));
    if (t === 'expense') {
      const sp = F.splits.filter(x => String(x.person).trim() || x.amount);
      if (sp.some(x => !String(x.person).trim() || !(num(x.amount) > 0))) return fail('Give each person a name and a share.');
      if (M.c(sp.reduce((a, x) => a + num(x.amount), 0)) > M.c(amount)) return fail('The shares add up to more than you paid.');
      for (const old of F.link) {
        const now = sp.find(x => x.id === old.id), paid = (st.find(i => i.id === old.id) || {}).paid || 0;
        if (!now && paid) return fail(`${old.person} already repaid part of this. Delete that repayment first.`);
        if (now && M.c(now.amount) < paid) return fail(`${old.person} already repaid ${plain(paid)}. The share cannot be lower.`);
        if (!now) ops.push(del('ious', old.id));
      }
      sp.forEach(x => ops.push(put('ious', { ...(F.link.find(i => i.id === x.id) || { forgiven: false, note: F.merchant }), id: x.id || uid('iou'), date: F.date, person: String(x.person).trim(), direction: 'owed_to_me', amount: num(x.amount), category_id: F.category_id, txn_id: F.id })));
    }
    if (t === 'friend_paid' || t === 'borrow') {
      const old = F.link[0]; if (t === 'friend_paid' && !F.person.trim()) return fail('Enter who paid.');
      if (old && M.c(amount) < ((st.find(i => i.id === old.id) || {}).paid || 0)) return fail('You already repaid more than that.');
      if (t === 'friend_paid' || old) ops.push(put('ious', { ...(old || { id: uid('iou'), forgiven: false, note: F.merchant }), date: F.date, person: F.person.trim(), direction: 'i_owe', amount, category_id: row.category_id, txn_id: F.id }));
    }
    if (F.iou_id) { const i = st.find(x => x.id === F.iou_id), was = M.c((s.transactions.find(x => x.id === F.id) || {}).amount); if (i && M.c(amount) - was > i.total - i.paid) return fail('That is more than what is still owed.'); }
    const edit = F.edit, cat = ['expense', 'friend_paid'].includes(t) && M.monthOf(F.date) === M.monthOf(today()) ? F.category_id : '';
    S.commit(ops); close(); toast(edit ? 'Changes saved' : 'Saved');
    if (cat) { const n = S.state(), cm = M.monthOf(today()); if (M.at(M.categories(n, today(), cm), cat, cm).available < 0) { month = cm; render(); catSheet(cat, true); } }
  }
  async function readShot(file) {
    const label = $('#scan'), id = F.id; label.textContent = 'Reading the screenshot';
    try {
      const url = URL.createObjectURL(file), img = new Image(); img.src = url;
      try { await img.decode(); } catch (e) { throw new Error('This phone could not open that image. Take a screenshot of it and try again.'); }
      const k = Math.min(1, 1800 / Math.max(img.width, img.height)), cv = document.createElement('canvas');
      cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k); cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url);
      const d = await S.scan(cv.toDataURL('image/jpeg', .88).split(',')[1], 'image/jpeg', today());
      if (!F || F.id !== id) return; // you closed the form
      const s = S.state(), has = (l, v) => l.some(r => r.id === v && live(r)) ? v : '', un = new Set(d.unsure || []);
      F.type = ['expense', 'income', 'refund', 'transfer'].includes(d.type) ? d.type : 'expense';
      F.amount = d.amount > 0 ? d.amount : ''; F.date = /^\d{4}-\d\d-\d\d$/.test(d.date) && d.date <= today() ? d.date : (un.add('date'), today());
      F.account_id = has(s.accounts, d.account_id); F.to_account_id = has(s.accounts, d.to_account_id); F.category_id = has(s.categories, d.category_id);
      F.merchant = d.merchant || ''; F.reference = d.reference || ''; F.source = 'screenshot';
      const need = ['amount', 'account_id', ...(F.type === 'transfer' ? ['to_account_id'] : F.type === 'income' ? [] : ['category_id'])];
      need.forEach(x => { if (!F[x]) un.add(x); });
      ['to_account_id', 'category_id', 'note', 'type'].forEach(x => { if (!need.includes(x)) un.delete(x); });
      F.unsure = [...un]; logForm(un.size ? 'Check the highlighted fields, then save.' : 'Check the details, then save.');
    } catch (e) { if (F && F.id === id) logForm(e.message); }
  }


  /* ---------- Category, moving money ---------- */
  const spare = (s, cats, id, positive, v) => { const left = M.toAssign(s, today()); return options(s.categories.filter(x => live(x) && x.id !== id && (!positive || M.at(cats, x.id, month).available > 0)).map(x => [x.id, `${x.name}, ${fmt(M.at(cats, x.id, month).available)}`]), v, positive && left <= 0 ? undefined : `Left to assign, ${fmt(left)}`); };
  function catSheet(id, over) {
    const s = S.state(), t = today(), cm = M.monthOf(t), k = s.categories.find(x => x.id === id), cats = M.categories(s, t, month), n = M.at(cats, id, month), left = M.toAssign(s, t), need = -n.available, past = month < cm; Sh = { id };
    const best = left >= need ? '' : (s.categories.filter(x => live(x) && x.id !== id && M.at(cats, x.id, month).available >= need).sort((a, b) => (a.kind === 'save') - (b.kind === 'save') || M.at(cats, b.id, month).available - M.at(cats, a.id, month).available)[0] || {}).id;
    const cover = need > 0 && !past ? `<form data-form="cover"><div class="set">${field('Cover from', `<select name="from">${spare(s, cats, id, true, best || '')}</select>`)}</div><p class="err" id="err" role="alert"></p><button class="btn">Cover ${fmt(need)}</button></form>` : '';
    if (over) return show(k.name, `<p class="big red">${fmt(n.available)}</p><p class="soft" style="margin-top:4px">You went over by ${fmt(need)}. Pick the category that covers it.</p>${cover}<button class="btn alt" style="margin-top:10px" data-do="close">Decide later</button>`);
    const list = catTx(s, id, month), tg = M.c(k.target);
    show(k.name, `<p class="big ${need > 0 ? 'red' : ''}">${fmt(n.available)}</p><p class="soft" style="margin-top:4px">Available${tg ? `. Target ${fmt(tg)}${Number(k.due_day) ? ', due ' + dt(M.dayIn(month, k.due_day)) : ''}` : ''}</p>${cover}
      ${past ? '' : `<div class="acts"><button data-do="assign">${svg('assign')}Assign</button><button data-do="move">${svg('move')}Move</button><button data-do="cat-edit" data-id="${esc(id)}">${svg('edit')}Edit</button></div>`}
      <div class="card" style="padding:16px;margin-top:14px"><div class="trio"><div><span class="soft small">Carried in</span><b>${whole(n.carry)}</b></div><div><span class="soft small">Assigned</span><b>${whole(n.assigned)}</b></div><div><span class="soft small">Used</span><b>${whole(-n.activity)}</b></div></div></div>
      <h2>${mName(month)}</h2><div class="card" style="margin-top:10px">${list.map(x => txRow(s, x, true)).join('') || '<p class="empty">Nothing yet.</p>'}</div>`, 'half');
  }
  function assignSheet() { const s = S.state(), id = Sh.id, n = M.at(M.categories(s, today(), month), id, month), v = n.assigned / 100; show('Assign to ' + nameOf(s.categories, id), `<form data-form="assign"><label class="amount"><span>₱</span><input name="amount" data-w aria-label="Assigned this month" inputmode="decimal" autocomplete="off" style="width:${wide(v)}" value="${v}"></label><p class="soft" style="text-align:center">Total for ${mName(month)}. ${fmt(M.toAssign(s, today()))} left to assign.</p><button class="btn">Save amount</button></form>`); Sh = { id }; }
  function moveSheet() { const s = S.state(), id = Sh.id, cats = M.categories(s, today(), month); show('Move from ' + nameOf(s.categories, id), `<form data-form="move"><label class="amount"><span>₱</span><input name="amount" data-w aria-label="Amount" inputmode="decimal" placeholder="0" autocomplete="off"></label><p class="soft" style="text-align:center">${fmt(M.at(cats, id, month).available)} available</p><div class="set">${field('To', `<select name="to">${spare(s, cats, id, false, '')}</select>`)}</div><p class="err" id="merr" role="alert"></p><button class="btn">Move money</button></form>`); Sh = { id }; }
  const moveRow = (from, to, amount, source) => put('budget', { id: uid('bud'), month, from_category_id: from, to_category_id: to, amount, source });
  function catEdit(id) {
    const s = S.state(), k = s.categories.find(x => x.id === id) || { kind: 'spend', group: '' }; Sh = { id };
    show(id ? 'Edit category' : 'Add category', `<form data-form="cat"><div class="set">${field('Name', `<input name="name" autocomplete="off" placeholder="Pets" value="${esc(k.name)}">`)}${field('Group', `<input name="group" list="grps" autocomplete="off" placeholder="Daily" value="${esc(k.group)}">`)}${field('Type', `<select name="kind">${options([['bill', 'Bill to pay'], ['spend', 'Everyday spending'], ['save', 'Money to keep']], k.kind)}</select>`)}</div><datalist id="grps">${groups(s).map(g => `<option value="${esc(g.name)}">`).join('')}</datalist>
      <div class="set">${field('Monthly target', `<input name="target" inputmode="decimal" autocomplete="off" placeholder="None" value="${esc(k.target || '')}">`)}${field('Due day', `<input name="due_day" inputmode="numeric" placeholder="None" autocomplete="off" value="${esc(k.due_day || '')}">`)}</div><p class="soft small" style="margin:8px 4px 0">Use 31 for month end.</p><p class="err" id="err" role="alert"></p><button class="btn">Save category</button></form>${id ? '<button class="btn del" data-do="cat-off">Remove category</button>' : ''}`);
  }
  function autoSheet() {
    const s = S.state(), r = M.autoAssign(s, today(), month); Sh = { plan: r.plan };
    show('Auto-assign', r.plan.length ? `<p class="soft">Overspending and bills due before payday come first. Savings come last.</p><div class="card" style="margin-top:14px">${r.plan.map(p => { const n = nameOf(s.categories, p.id); return `<div class="item">${tile(look(n))}<span class="grow"><b>${esc(n)}</b>${p.short ? `<br><span class="soft small">${fmt(p.short)} short of target</span>` : ''}</span><span class="num">${fmt(p.amount)}</span></div>`; }).join('')}</div><p class="soft small" style="margin:12px 4px 0">${fmt(r.left)} stays unassigned.</p><div class="foot"><button class="btn" data-do="auto-go">Assign ${fmt(r.plan.reduce((a, p) => a + p.amount, 0))}</button></div>`
      : `<p>${M.toAssign(s, today()) <= 0 ? 'You have no money left to assign. Log your pay first, or move money between categories.' : 'Every target is funded. Set a target on a category to use auto-assign.'}</p>`, 'full');
  }

  /* ---------- IOU sheets ---------- */
  function person(name) {
    const s = S.state(), p = M.people(s, today()).list.find(x => x.name.toLowerCase() === String(name).toLowerCase()); if (!p) { close(); return; }
    const pay = (dir, total) => `<h2>${dir === 'in' ? 'They paid you back' : 'You paid them back'}</h2><form data-form="settle" data-dir="${dir}"><div class="set">${field('Amount', `<input name="amount" inputmode="decimal" autocomplete="off" value="${total / 100}">`)}${field(dir === 'in' ? 'Into' : 'Paid with', `<select name="account">${acctOpts(s, '', NONE)}</select>`)}${field('Date', `<input name="date" type="date" max="${today()}" value="${today()}">`)}</div><p class="err" role="alert"></p><button class="btn">Record repayment</button></form>`;
    show(p.name, `<div class="card">${p.items.map(i => `<div class="item flat"><span class="grow"><b>${esc(i.note || (i.direction === 'i_owe' ? 'You owe' : 'Owes you'))}</b><br><span class="soft small">${dt(i.date)}${i.paid ? ', ' + fmt(i.paid) + ' repaid' : ''}</span></span><span class="num ${i.direction === 'i_owe' ? 'red' : 'green'}">${i.direction === 'i_owe' ? '−' : '+'}${fmt(i.left)}<br><button class="link small" style="min-height:32px" data-do="forgive" data-id="${esc(i.id)}">Write off</button></span></div>`).join('')}</div>${p.owesMe ? pay('in', p.owesMe) : ''}${p.iOwe ? pay('out', p.iOwe) : ''}`, 'full'); Sh = { p };
  }
  function settle(f) {
    const s = S.state(), dir = f.dataset.dir, d = new FormData(f), account = d.get('account'), date = d.get('date'), err = t => { f.querySelector('.err').textContent = t; };
    let left = M.c(num(d.get('amount')));
    const items = Sh.p.items.filter(i => (i.direction === 'i_owe') === (dir === 'out')).sort((a, b) => a.date < b.date ? -1 : 1), total = items.reduce((a, i) => a + i.left, 0);
    if (!(left > 0)) return err('Enter an amount above zero.');
    if (left > total) return err(`Only ${plain(total)} is still owed.`);
    if (!account) return err('Pick an account.');
    if (!date || date > today()) return err('Pick a date that is not in the future.');
    const a = s.accounts.find(x => x.id === account); if (a.opening_date > date) return err(`${a.name} starts on ${dt(a.opening_date)}. Its opening balance already includes this.`);
    const ops = [];
    items.forEach(i => { const pay = Math.min(left, i.left); if (pay <= 0) return; left -= pay; ops.push(put('transactions', txRowOut({ id: uid('tx'), date, type: dir === 'in' ? 'repay_in' : 'repay_out', amount: pay / 100, account_id: account, category_id: dir === 'in' ? i.category_id : '', merchant: Sh.p.name, note: i.note, iou_id: i.id, source: 'manual' }))); });
    S.commit(ops); close(); toast('Repayment recorded');
  }

  function iouNew(dir) {
    const s = S.state(); dir = dir === 'i_owe' ? dir : 'owed_to_me';
    show('Add IOU', `<form data-form="iou"><div class="seg" role="group" aria-label="Direction"><button type="button" data-do="iou-dir" data-id="owed_to_me" aria-pressed="${dir === 'owed_to_me'}">They owe me</button><button type="button" data-do="iou-dir" data-id="i_owe" aria-pressed="${dir === 'i_owe'}">I owe them</button></div>
      <label class="amount"><span>₱</span><input name="amount" data-w aria-label="Amount" inputmode="decimal" placeholder="0" autocomplete="off"></label><div class="set">${field('Name', '<input name="person" list="names" placeholder="Name" autocomplete="off">')}${field('For', '<input name="note" placeholder="Optional" autocomplete="off">')}${field('Date', `<input name="date" type="date" max="${today()}" value="${today()}">`)}</div><datalist id="names">${[...new Set(s.ious.map(i => i.person))].map(n => `<option value="${esc(n)}">`).join('')}</datalist>
      <div class="set">${field('Cash moved', `<select name="account">${acctOpts(s, '', 'No, record only')}</select>`)}${dir === 'owed_to_me' ? field('Refills', `<select name="category">${catOpts(s, '', 'Left to assign')}</select>`) : ''}</div><p class="soft small" style="margin:10px 4px 0">For a shared bill, log the purchase and split it there.</p><p class="err" id="err" role="alert"></p><button class="btn">Save IOU</button></form>`); Sh = { dir };
  }

  /* ---------- Account sheets ---------- */
  function account(id) {
    const s = S.state(), t = today(), a = s.accounts.find(x => x.id === id), b = M.balances(s, t)[id], card = a.type === 'card', k = lastCheck(s, id), list = s.transactions.filter(x => x.date && (x.account_id === id || x.to_account_id === id)).sort(byDate).slice(0, 12);
    let bill = ''; if (card) { const c = M.cardBill(s, a, t); bill = `<div class="card" style="margin-top:14px"><div class="item flat"><span class="grow"><b>This bill</b><br><span class="soft small">Due ${dt(c.due)}</span></span><span class="num">${fmt(c.billLeft)}</span></div><div class="item flat"><span class="grow"><b>Next bill</b><br><span class="soft small">Closes ${dt(c.nextClose)}, due ${dt(c.nextDue)}</span></span><span class="num">${fmt(c.open)}</span></div></div>`; }
    show(a.name, `<p class="big">${fmt(card ? -b : b)}</p><p class="soft" style="margin-top:4px">${card ? 'You owe. ' : ''}${k ? (k.gap ? `Off by ${fmt(M.c(k.gap))} on ${dt(k.date)}` : `Matched your bank ${dt(k.date)}`) : 'Not checked against your bank yet'}</p><div class="acts"><button data-do="reconcile">${svg('scale')}Check</button><button data-do="acct-log" data-id="${esc(id)}">${svg('list')}Activity</button><button data-do="acct-edit" data-id="${esc(id)}">${svg('edit')}Edit</button></div>${bill}<h2>Recent</h2><div class="card" style="margin-top:10px">${list.map(x => txRow(s, x, true)).join('') || '<p class="empty">Nothing yet.</p>'}</div>`, 'half');
  }
  function acctEdit(id, type) {
    const s = S.state(), a = s.accounts.find(x => x.id === id) || { type: 'bank', opening_date: today() }; type = type || a.type; const card = type === 'card';
    show(id ? 'Edit account' : 'Add account', `<form data-form="acct"><div class="set">${field('Name', `<input name="name" autocomplete="off" placeholder="Maya" value="${esc(a.name)}">`)}${field('Type', `<select name="type" id="atype">${options([['bank', 'Bank'], ['ewallet', 'E-wallet'], ['cash', 'Cash'], ['card', 'Credit card'], ['investment', 'Investment']], type)}</select>`)}</div><div class="set">${field(card ? 'What you owed' : 'Opening balance', `<input name="opening" inputmode="decimal" autocomplete="off" value="${a.opening_balance ? (card ? -a.opening_balance : a.opening_balance) : ''}" placeholder="0">`)}${field('As of', `<input name="date" type="date" max="${today()}" value="${esc(a.opening_date)}">`)}</div>
      ${card ? `<div class="set">${field('Cutoff day', `<input name="cutoff" inputmode="numeric" value="${esc(a.cutoff_day || '')}">`)}${field('Day you pay', `<input name="due" inputmode="numeric" value="${esc(a.due_day || '')}">`)}</div><p class="soft small" style="margin:8px 4px 0">Use 31 for month end.</p>` : ''}<p class="err" id="err" role="alert"></p><button class="btn">Save account</button></form>${id ? '<button class="btn del" data-do="acct-off">Remove account</button>' : ''}`); Sh = { id };
  }

  /* ---------- Forms ---------- */
  const forms = {
    async connect(f) {
      const d = new FormData(f), url = d.get('url').trim(), b = f.querySelector('.btn');
      if (!/^https:\/\/script\.google\.com\/.+\/exec$/.test(url) && !/^http:\/\/(localhost|127\.0\.0\.1)[:/]/.test(url)) return fail('The address starts with https://script.google.com and ends in /exec.');
      const key = (d.get('key') || '').trim(); b.disabled = true; b.textContent = 'Connecting'; fail('');
      try { await S.connect(url, d.get('pass').trim()); let bad = ''; if (key) try { await S.setKey(key); } catch (e) { bad = e.message; } render.connect = false; tab = bad ? 'setup' : 'home'; document.activeElement.blur(); render(); toast(bad || 'Connected'); } catch (e) { fail(e.message); b.disabled = false; b.textContent = 'Connect'; }
    },
    log: saveLog, settle,
    async key(f) {
      const e = f.querySelector('.err'), b = f.querySelector('.btn'), k = new FormData(f).get('key').trim(); if (!k) { e.textContent = 'Paste a key first.'; return; }
      e.textContent = ''; b.disabled = true; b.textContent = 'Testing';
      try { await S.setKey(k); f.reset(); document.activeElement.blur(); render(); toast('Key works and is saved'); } catch (x) { e.textContent = x.message; b.disabled = false; b.textContent = 'Test and save key'; }
    },
    reconcile(f) {
      const s = S.state(), d = new FormData(f), ops = []; let n = 0, look = 0;
      for (const a of s.accounts.filter(live)) {
        const raw = (d.get(a.id) || '').trim(); if (!raw) continue; const v = num(raw); if (isNaN(v)) return fail(`Enter a number for ${a.name}.`);
        const gap = recGap(a, v), fix = gap && d.get('fix:' + a.id) === 'fix', bank = a.type === 'card' ? -v : v; n++; if (gap && !fix) look++;
        ops.push(put('checks', { id: uid('chk'), date: today(), account_id: a.id, bank_balance: bank, app_balance: fix ? bank : Sh.b[a.id] / 100, gap: fix ? 0 : gap / 100 }));
        if (fix) ops.push(put('transactions', txRowOut({ id: uid('tx'), date: today(), type: 'adjust', amount: gap / 100, account_id: a.id, merchant: 'Balance fix', source: 'check' })));
      }
      if (!n) return fail('Type at least one balance.'); S.commit(ops); close(); toast(look ? `${n} checked, ${look} to look for` : n === 1 ? 'Balance checked' : `${n} balances checked`);
    },
    assign(f) {
      const v = num(new FormData(f).get('amount') || 0), n = M.at(M.categories(S.state(), today(), month), Sh.id, month), diff = M.c(v) - n.assigned;
      if (isNaN(v)) return toast('Enter a number.');
      if (diff) S.commit([diff > 0 ? moveRow('', Sh.id, diff / 100, 'assign') : moveRow(Sh.id, '', -diff / 100, 'assign')]); close(); toast('Amount saved');
    },
    move(f) {
      const d = new FormData(f), v = num(d.get('amount')), n = M.at(M.categories(S.state(), today(), month), Sh.id, month);
      if (!(v > 0)) { $('#merr').textContent = 'Enter an amount above zero.'; return; }
      if (M.c(v) > n.available) { $('#merr').textContent = `Only ${plain(Math.max(0, n.available))} is available.`; return; }
      S.commit([moveRow(Sh.id, d.get('to'), v, 'move')]); close(); toast('Money moved');
    },
    cover(f) {
      const s = S.state(), from = new FormData(f).get('from'), cats = M.categories(s, today(), month), need = -M.at(cats, Sh.id, month).available;
      if (from === null) return fail('No category has money to spare. Log income or fund this next month.');
      const have = from ? M.at(cats, from, month).available : M.toAssign(s, today()), give = Math.min(need, have);
      if (give <= 0) return fail('That one has nothing to spare. Pick another.');
      const id = Sh.id; S.commit([moveRow(from, id, give / 100, 'cover')]); if (give < need) { catSheet(id, true); toast(`Covered ${plain(give)}`); } else { close(); toast('Covered'); }
    },
    cat(f) {
      const s = S.state(), d = new FormData(f), name = d.get('name').trim(), target = num(d.get('target') || 0), due = d.get('due_day').trim();
      if (!name) return fail('Enter a name.');
      if (!(target >= 0)) return fail('Enter the target as a number.');
      if (due && !(Number.isInteger(+due) && +due >= 1 && +due <= 31)) return fail('Use a due day from 1 to 31.');
      if (s.categories.some(k => live(k) && k.id !== Sh.id && k.name.toLowerCase() === name.toLowerCase())) return fail('You already have a category with that name.');
      const old = s.categories.find(k => k.id === Sh.id);
      S.commit([put('categories', { ...(old || { id: newSlug(name, s.categories), active: true, sort: Math.max(0, ...s.categories.map(k => +k.sort || 0)) + 1 }), name, group: d.get('group').trim() || 'Other', kind: d.get('kind'), target, due_day: due ? +due : '' })]); close(); toast('Category saved');
    },
    iou(f) {
      const s = S.state(), d = new FormData(f), dir = Sh.dir, amount = num(d.get('amount')), who = d.get('person').trim(), acct = d.get('account'), cat = d.get('category') || '', date = d.get('date'), note = d.get('note').trim();
      if (!(amount > 0)) return fail('Enter an amount above zero.'); if (!who) return fail('Enter a name.'); if (!dateOk(s, date, [acct])) return;
      if (acct && dir === 'owed_to_me' && !cat) return fail('Pick the category you lent from.');
      const id = uid('iou'), tid = acct ? uid('tx') : '', ops = [];
      if (acct) ops.push(put('transactions', txRowOut({ id: tid, date, type: dir === 'i_owe' ? 'borrow' : 'expense', amount, account_id: acct, category_id: cat, merchant: who, note, source: 'manual' })));
      ops.push(put('ious', { id, date, person: who, direction: dir, amount, category_id: cat, note, txn_id: tid, forgiven: false })); S.commit(ops); close(); toast('IOU saved');
    },
    acct(f) {
      const s = S.state(), d = new FormData(f), name = d.get('name').trim(), type = d.get('type'), o = num(d.get('opening') || 0), cut = +d.get('cutoff'), due = +d.get('due'), day = n => Number.isInteger(n) && n >= 1 && n <= 31, old = s.accounts.find(x => x.id === Sh.id), date = d.get('date');
      if (!name) return fail('Enter a name.'); if (isNaN(o)) return fail('Enter the opening balance as a number.'); if (!date) return fail('Pick the date of the opening balance.');
      if (type === 'card' && (!day(cut) || !day(due))) return fail('Use cutoff and payment days from 1 to 31.');
      const early = old && s.transactions.find(t => t.date && t.date < date && (t.account_id === old.id || t.to_account_id === old.id)); if (early) return fail(`You have a transaction from ${dt(early.date)} on this account. Pick that date or earlier.`);
      S.commit([put('accounts', { ...(old || { id: newSlug(name, s.accounts), active: true, sort: Math.max(0, ...s.accounts.map(k => +k.sort || 0)) + 1 }), name, type, opening_balance: type === 'card' ? -o : o, opening_date: date, cutoff_day: type === 'card' ? cut : '', due_day: type === 'card' ? due : '' })]); close(); toast('Account saved');
    },
    pay(f) {
      const d = new FormData(f), days = d.get('days').split(/[,\s]+/).filter(Boolean).map(Number); if (!days.length || days.some(n => !Number.isInteger(n) || n < 1 || n > 31)) { f.querySelector('.err').textContent = 'Enter days from 1 to 31, such as 12, 27.'; return; };
      S.commit([put('settings', { key: 'pay_days', value: days.join(',') }), put('settings', { key: 'weekend_rule', value: d.get('rule') })]); document.activeElement.blur(); render(); toast('Paydays saved');
    }
  };
  const newSlug = (name, list) => { const b = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'item'; let id = b, n = 2; while (list.some(r => r.id === id)) id = b + '-' + n++; return id; };

  /* ---------- Taps ---------- */
  function twice(b, text) { if (b.dataset.sure) return true; b.dataset.sure = 1; b.textContent = text; return false; }

  const act = {
    go(id) { const same = tab === id; tab = id; month = M.monthOf(today()); shown = 60; if (id !== 'activity') { q = ''; acctFilter = ''; } if (document.activeElement) document.activeElement.blur(); render(); scrollTo({ top: 0, behavior: same ? 'smooth' : 'instant' }); nav.classList.remove('min'); },
    page(id) { if (!sheet.hidden) close(); pick = ''; act.go(id); }, menu, why, reconcile, over: id => { month = M.monthOf(today()); catSheet(id, true); }, spent, pick(m) { pick = m; render(); },
    grab() { if (swallow) return; stop > 0 ? snap(0) : close(); },
    month(n) { month = M.addMonths(month, +n); render(); }, hide() { S.toggleHide(); if (!sheet.hidden) close(); else render(); }, more() { shown += 100; render(); },
    sync() { if (S.demo) toast('Connect your sheet to save for real'); else S.sync(); }, reconnect() { render.connect = true; main.innerHTML = ''; render(); scrollTo(0, 0); }, back() { render.connect = false; render(); },
    demo() { S.startDemo(today()); render.connect = false; tab = 'home'; render(); scrollTo(0, 0); }, close, log: () => startLog(),
    edit(id) { startLog(S.state().transactions.find(t => t.id === id)); }, assign: assignSheet, move: moveSheet,
    type(id) { F.type = id; logForm(); }, 'split-add'() { F.splits.push({ person: '', amount: '' }); logForm(); const e = sheet.querySelectorAll('[data-k=person]'); e[e.length - 1].focus(); }, 'split-del'(i) { F.splits.splice(+i, 1); logForm(); },
    'split-even'() { const a = M.c(num(F.amount) || 0), each = Math.floor(a / (F.splits.length + 1)); if (!each) return fail('Enter the full amount first.'); F.splits.forEach(x => { x.amount = each / 100; }); logForm(); },
    merge(id) { const s = S.state(), t = s.transactions.find(x => x.id === id), out = t.type === 'expense'; if (!dateOk(s, F.date, [F.account_id])) return; S.commit([put('transactions', { ...t, type: 'transfer', account_id: out ? t.account_id : F.account_id, to_account_id: out ? F.account_id : t.account_id, category_id: '', reference: t.reference || F.reference })]); close(); toast('Saved as one transfer'); },
    'tx-del'(_, b) {
      const s = S.state(), st = M.ious(s, today()); if (st.some(i => i.txn_id === F.id && i.paid)) return fail('Someone already repaid part of this. Delete that repayment first.');
      if (!twice(b, F.link.length ? 'Tap again to delete this and its IOUs' : 'Tap again to delete')) return; S.commit([del('transactions', F.id), ...F.link.map(i => del('ious', i.id))]); close(); toast('Deleted');
    },
    cat: id => catSheet(id), 'cat-edit': catEdit, auto: autoSheet,
    'auto-go'() { S.commit(Sh.plan.map(p => moveRow('', p.id, p.amount / 100, 'auto'))); close(); toast('Money assigned'); },
    'cat-off'(_, b) {
      const s = S.state(), cm = M.monthOf(today()), k = s.categories.find(x => x.id === Sh.id), cs = M.categories(s, today(), cm), have = M.at(cs, k.id, cm).available; if (have < 0) return fail('Cover the overspending first.');
      if (cs[k.id].future > 0) return fail('You assigned money to this in a later month. Move it out first.');
      if (!twice(b, have ? `Tap again. ${plain(have)} goes back to left to assign` : 'Tap again to remove')) return;
      const ops = [put('categories', { ...k, active: false })]; if (have) ops.push(put('budget', { id: uid('bud'), month: cm, from_category_id: k.id, to_category_id: '', amount: have / 100, source: 'removed' })); S.commit(ops); close(); toast('Category removed');
    },
    person, 'iou-new': () => iouNew(), 'iou-dir': iouNew,
    forgive(id, b) { if (!twice(b, 'Tap again to write off')) return; const i = S.state().ious.find(x => x.id === id), p = Sh.p.name; S.commit([put('ious', { ...i, forgiven: true })]); person(p); toast('Written off'); },
    account, 'acct-edit': id => acctEdit(id), 'acct-log'(id) { close(); act.go('activity'); acctFilter = id; render(); },
    'acct-off'(_, b) { const s = S.state(), a = s.accounts.find(x => x.id === Sh.id); if (M.balances(s, today())[a.id]) return fail('Bring this balance to zero first, or its money drops out of view.'); if (!twice(b, 'Tap again to remove')) return; S.commit([put('accounts', { ...a, active: false })]); close(); toast('Account removed'); },
    off(_, b) { if (!S.demo && !twice(b, S.queue.length ? 'Tap again. Unsent changes will be lost' : 'Tap again to disconnect')) return; S.disconnect(); close(); main.innerHTML = ''; render(); scrollTo(0, 0); }
  };
  document.addEventListener('click', e => { const b = e.target.closest('[data-do]'); if (!b || !act[b.dataset.do]) return; if (swallow && sheet.contains(b)) return; act[b.dataset.do](b.dataset.id, b); });
  document.addEventListener('submit', e => { e.preventDefault(); forms[e.target.dataset.form](e.target); });
  document.addEventListener('input', e => {
    const t = e.target;
    if (t.id === 'q') { q = t.value; shown = 60; $('#results').innerHTML = results(); }
    if (t.id === 'af') { acctFilter = t.value; $('#results').innerHTML = results(); }
    if (t.dataset.rec) recLine(t);
    if (t.dataset.w !== undefined || t.dataset.f === 'amount') t.style.width = wide(t.value);
    if (!F) return;
    if (t.dataset.f === 'account_id' && (t.value === FRIEND) !== (F.type === 'friend_paid')) { F.type = t.value === FRIEND ? 'friend_paid' : 'expense'; F.account_id = t.value === FRIEND ? '' : t.value; if (F.type === 'friend_paid') F.splits = []; logForm(); return; }
    if (t.dataset.f) { F[t.dataset.f] = t.value === FRIEND ? '' : t.value; F.unsure = F.unsure.filter(x => x !== t.dataset.f); t.closest('label').classList.remove('check'); }
    if (t.dataset.split) F.splits[+t.dataset.split][t.dataset.k] = t.value;
    const mine = $('#mine'); if (mine) mine.textContent = 'Your share: ' + plain(M.c((num(F.amount) || 0) - F.splits.reduce((a, x) => a + (num(x.amount) || 0), 0)));
    if (t.dataset.f) { const s = S.state(); $('#match').innerHTML = matchBox(s); $('#save').textContent = saveLabel(s); }
  });
  document.addEventListener('change', e => { if (e.target.id === 'file' && e.target.files[0]) readShot(e.target.files[0]); if (e.target.id === 'atype') { const n = sheet.querySelector('[name=name]').value; acctEdit(Sh.id, e.target.value); sheet.querySelector('[name=name]').value = n; } });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !sheet.hidden) close(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - (S.at || 0) > 60000) S.sync(); });
  addEventListener('online', () => S.sync());

  S.onChange = render;
  render(); S.sync();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
