/* Screens. Money math lives in money.js and saving lives in sync.js. */
(function () {
  'use strict';
  const M = self.Money, S = self.Sync, $ = s => document.querySelector(s);
  const main = $('#main'), nav = $('#nav'), sheet = $('#sheet'), scrim = $('#scrim');
  const esc = v => String(v === undefined || v === null ? '' : v).replace(/[&<>"']/g, x => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[x]));
  const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const plain = n => { const a = Math.abs(n); return (n < 0 ? '−' : '') + '₱' + (a / 100).toLocaleString('en-PH', { minimumFractionDigits: a % 100 ? 2 : 0, maximumFractionDigits: 2 }); };
  const whole = n => plain(Math.round(n / 100) * 100);
  const fmt = plain;
  const dt = (s, o) => new Date(s + 'T00:00:00').toLocaleDateString('en-US', o || { month: 'short', day: 'numeric' });
  const mName = m => dt(m + '-01', { month: 'long', year: 'numeric' });
  const uid = p => p + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const put = (tab, row) => ({ tab, op: 'put', row: tab === 'settings' || tab === 'accounts' || tab === 'categories' ? row : { ...row, updated: new Date().toISOString() } });
  const del = (tab, id) => ({ tab, op: 'delete', row: { id } });
  const num = v => { const n = Number(String(v).replace(/[₱,\s]/g, '')); return isFinite(n) ? Math.round(n * 100) / 100 : NaN; };
  const live = r => r.active !== false;


  const svg = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${self.ICONS[k]}</svg>`;
  const TYPES = { expense: 'Spent', income: 'Income', refund: 'Refund', transfer: 'Transfer', friend_paid: 'Friend paid', repay_in: 'Repaid to you', repay_out: 'You repaid', borrow: 'Borrowed', adjust: 'Balance fix' };

  const NONE = 'Pick one', FRIEND = '__friend';

  let tab = 'home', month = M.monthOf(today()), pick = '', lift = '', q = '', acctFilter = '', monthFilter = '', shown = 60, F = null, Sh = null;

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
    if (S.demo) return 'Sample data. Nothing gets saved.';
    if (S.error) return S.error.message;
    if (S.busy) return S.queue.length ? 'Saving' : 'Updating';
    return S.at ? 'Updated ' + new Date(S.at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '';
  }


  /* The main number on a page. It starts hidden every time the app opens. */
  const hero = (label, n, sub, btn) => `<div class="hero"><div class="eye"><h1>${label}</h1><button data-do="hide" aria-pressed="${S.hide}" aria-label="${S.hide ? 'Show amount' : 'Hide amount'}">${svg(S.hide ? 'off' : 'eye')}</button></div><div class="row"><div class="grow"><button class="big" data-do="${tab === 'home' ? 'why' : 'hide'}">${S.hide ? '₱•••••' : (n < 0 ? '<span class="red">' : '<span>') + plain(n) + '</span>'}</button>${sub ? `<p class="soft">${sub}</p>` : ''}</div>${btn || ''}</div></div>`;
  const line = (name, amount, go, note) => `<${go ? 'button' : 'div'} class="line" ${go || ''}><span class="grow"><b class="clip">${name}</b>${note ? `<small class="clip">${note}</small>` : ''}</span><span class="num">${amount}</span></${go ? 'button' : 'div'}>`;
  const head = (t, right) => `<div class="head2"><h2>${t}</h2>${right || ''}</div>`;
  const soonDay = d => { const n = M.daysBetween(today(), d); return n === 0 ? 'today' : n === 1 ? 'tomorrow' : n > 1 && n < 7 ? dt(d, { weekday: 'long' }) : dt(d); };
  const longDay = d => dt(d, { month: 'long', day: 'numeric' });
  const monthOnly = m => dt(m + '-01', m.slice(0, 4) === today().slice(0, 4) || M.addMonths(M.monthOf(today()), 11) >= m ? { month: 'long' } : { month: 'long', year: 'numeric' });

  /* Card colors, picked by eye. You can change each one in Edit account. */
  const PAINT = [[/gcash/, '#1467E8'], [/mari/, '#FFA869'], [/union/, '#F2640C'], [/maya/, '#35C27A'], [/cimb/, '#A3202F'], [/banko/, '#6D2C91'], [/bpi/, '#B11116'], [/bdo/, '#123C8C'], [/cash/, '#D9D9D3']];
  const MORE = ['#8FA3B8', '#C9B8E8', '#7FC7C2', '#E8D27A'];
  const paint = (a, i) => /^#[0-9a-f]{6}$/i.test(a.color) ? a.color : (PAINT.find(([r]) => r.test(String(a.name).toLowerCase())) || [0, MORE[(i || 0) % MORE.length]])[1];
  const inkOn = hex => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b > .2 ? '#0E0E0D' : '#FFFFFF'; };

  /* ---------- Home ---------- */
  const owes = p => [p.owesMe ? `<span class="green">+${fmt(p.owesMe)}</span>` : '', p.iOwe ? `−${fmt(p.iOwe)}` : ''].filter(Boolean).join('<br>');
  const oldScript = () => !S.demo && S.info.version && parseFloat(S.info.version) < 1.2;
  function blocks(s, t) {
    const cm = M.monthOf(t), left = M.toAssign(s, t), cats = M.categories(s, t, cm), w = M.payWindow(s, t), all = s.accounts.filter(live); let out = '';
    const block = (cls, style, a, b, go, note) => `<button class="block ${cls}" style="${style}" ${go}><span class="row"><span>${a}</span>${note ? `<span>${note}</span>` : `<b>${b}</b>`}</span>${note ? `<strong>${b}</strong>` : ''}</button>`;
    all.forEach((a, i) => { if (a.type !== 'card') return; const b = M.cardBill(s, a, t), n = M.daysBetween(t, b.due), bg = paint(a, i); if (b.billLeft > 0 && n <= 14) out += block('tall', `background:${bg};color:${inkOn(bg)}`, esc(a.name) + ' bill', fmt(b.billLeft), `data-do="account" data-id="${esc(a.id)}"`, (n < 0 ? 'Was due ' : 'Due ') + soonDay(b.due)); });
    s.categories.filter(live).forEach(k => { const v = M.at(cats, k.id, cm).available; if (v < 0) out += block('bad', '', `${esc(k.name)} is over`, fmt(v), `data-do="over" data-id="${esc(k.id)}"`); });
    if (left) out += block(left < 0 ? 'bad' : 'white', '', left < 0 ? 'Assigned too much' : 'Left to assign', S.hide ? '₱•••••' : fmt(Math.abs(left)), 'data-do="go" data-id="budget"');
    const due = all.filter(a => !((lastCheck(s, a.id) || {}).date >= w.last));
    if (due.length && s.transactions.length) out += block('dim', '', 'Check your balances', due.length === all.length ? 'Since payday' : `${due.length} left`, 'data-do="reconcile"');
    return out ? `<div class="blocks">${out}</div>` : '';
  }
  function home() {
    const s = S.state(), t = today(), safe = M.safeToSpend(s, t), ppl = M.people(s, t), days = M.daysBetween(t, safe.until), net = ppl.owesMe - ppl.iOwe, recent = s.transactions.filter(x => x.date).sort(byDate).slice(0, 5);
    const bad = S.error && ['bad_pass', 'locked', 'not_script', 'no_passcode'].includes(S.error.code), wait = S.error || S.demo;
    const daily = safe.amount > 0 && days > 0 ? `<span class="ink">${S.hide ? '₱•••' : fmt(Math.floor(safe.amount / days / 100) * 100)} a day</span> until payday, ${longDay(safe.until)}.` : `Payday is ${longDay(safe.until)}.`;
    return `<div class="page">${wait ? `<button class="status ${S.error ? 'red' : ''}" data-do="${bad ? 'reconnect' : 'sync'}">${esc(syncLine())}</button>` : ''}
      ${oldScript() ? '<button class="note" data-do="page" data-id="setup"><b>Update your Google script.</b> Goals and card colors need the new Code.gs.</button>' : ''}
      ${hero('Safe to spend', safe.amount, daily)}${blocks(s, t)}
      <section>${head('IOUs', `<span class="soft num">${net ? (net > 0 ? '+' : '') + fmt(net) : ''}</span>`)}${ppl.list.slice(0, 5).map(p => line(esc(p.name), owes(p), `data-do="person" data-id="${esc(p.name)}"`)).join('')}<div class="row"><button class="link" data-do="iou-new">Add IOU</button>${ppl.list.length > 5 ? `<button class="link" data-do="page" data-id="ious">See all ${ppl.list.length}</button>` : ''}</div></section>
      <section>${head('Recent', '<button class="link soft" data-do="go" data-id="activity">See all</button>')}${recent.map(x => txRow(s, x, true)).join('') || '<p class="soft empty">Tap plus to log your first transaction.</p>'}</section></div>`;
  }
  function why() {
    if (S.hide) { act.hide(); return; }
    const x = M.safeToSpend(S.state(), today());
    show('Safe to spend', `<p class="big">${fmt(x.amount)}</p><p class="soft">Until ${dt(x.until, { weekday: 'long', month: 'long', day: 'numeric' })}</p><div class="gap">${line('Cash', fmt(x.cash), '', 'Everything in your accounts')}${line('Card debt', fmt(-x.cardDebt), '', 'All of it, billed or not')}${x.iOwe ? line('You owe people', fmt(-x.iOwe)) : ''}${line('Bills', fmt(-x.bills), '', 'Set aside, or due before payday')}${line('Savings', fmt(-x.savings))}${x.later ? line('Later months', fmt(-x.later), '', 'Already assigned ahead') : ''}</div>`, 'half');
  }

  /* ---------- Budget ---------- */
  const monthHead = max => `<div class="row mhead"><span class="soft">${monthOnly(month)}</span><span class="arrows"><button data-do="month" data-id="-1" aria-label="Previous month">${svg('left')}</button><button data-do="month" data-id="1" aria-label="Next month"${month >= max ? ' disabled' : ''}>${svg('right')}</button></span></div>`;
  function budget() {
    const s = S.state(), t = today(), cm = M.monthOf(t), cats = M.categories(s, t, month), left = M.toAssign(s, t), past = month < cm, next = M.payWindow(s, t).next;
    const short = s.categories.filter(live).filter(k => { const n = M.at(cats, k.id, month), g = M.goal(k, n, month); return n.available < 0 || g.need > 0 && k.kind !== 'save' && (!Number(k.due_day) || M.dayIn(month, k.due_day) < next); }).length;
    const sub = past ? 'This month is closed.' : short ? `<span class="ink">${short} need${short === 1 ? 's' : ''} money</span> by ${longDay(next)}.` : 'Nothing needs money before payday.';
    return `<div class="page">${monthHead(M.addMonths(cm, 1))}${hero(left < 0 ? 'Assigned too much' : 'Left to assign', left, sub, past ? '' : '<button class="btn slim" data-do="auto">Auto-assign</button>')}
      ${groups(s).map(g => `<section>${head(esc(g.name), `<span class="soft num">${whole(g.items.reduce((a, k) => a + M.at(cats, k.id, month).available, 0))}</span>`)}<div class="bars">${g.items.map(k => catBar(k, M.at(cats, k.id, month))).join('')}</div></section>`).join('')}
      <button class="btn alt" data-do="cat-edit" data-id="">Add category</button></div>`;
  }
  /* Each row is its own bar. White shows what is left. */
  function catBar(k, n) {
    const g = M.goal(k, n, month), have = n.carry + n.assigned, over = n.available < 0, w = over ? 0 : g.type === 'balance' ? g.pct : have > 0 ? Math.min(100, n.available / have * 100) : n.available > 0 ? 100 : 0;
    const row = `<span class="clip">${esc(k.name)}</span><b>${fmt(n.available)}</b>`;
    return `<button class="bar ${over ? 'over' : ''}" data-do="cat" data-id="${esc(k.id)}"><span class="in">${row}</span><span class="in lit" aria-hidden="true" style="clip-path:inset(0 ${100 - w}% 0 0)">${row}</span></button>`;
  }
  function goalText(k, g) {
    if (!g.target) return 'No goal yet';
    if (g.type === 'refill') return `Refills to ${fmt(g.target)} every month${Number(k.due_day) ? ', due ' + dt(M.dayIn(month, k.due_day)) : ''}`;
    if (g.type === 'add') return `Adds ${fmt(g.target)} every month`;
    if (g.done || !g.monthly && g.date) return 'Fully funded';
    return g.date ? `${fmt(g.monthly)} a month until ${monthOnly(g.date)}` : g.monthly ? `${fmt(g.monthly)} a month, no deadline` : 'No monthly plan';
  }

  /* ---------- Activity ---------- */
  function txRow(s, t, dated) {
    const inn = ['income', 'refund', 'repay_in', 'borrow'].includes(t.type) || t.type === 'adjust' && t.amount > 0, a = Math.abs(M.c(t.amount)), iou = s.ious.find(i => i.id === t.iou_id), link = s.ious.filter(i => i.txn_id === t.id), cat = nameOf(s.categories, t.category_id), acct = nameOf(s.accounts, t.account_id);
    const title = t.merchant || (iou ? iou.person : '') || TYPES[t.type] || t.type;
    const what = t.type === 'transfer' ? `${acct} to ${nameOf(s.accounts, t.to_account_id)}` : [t.type === 'expense' || t.type === 'friend_paid' || t.type === 'refund' ? cat || 'No category' : TYPES[t.type], t.type === 'friend_paid' ? `${link[0] ? link[0].person : 'a friend'} paid` : t.type === 'expense' && link.length ? `split with ${link.map(i => i.person).join(' and ')}` : acct].filter(Boolean).join(', ');
    return line(esc(title), `<span class="${inn ? 'green' : ''}">${inn ? '+' : t.type === 'adjust' ? '−' : ''}${fmt(a)}</span>`, `data-do="edit" data-id="${esc(t.id)}"`, esc(dated ? `${soonDay(t.date) === 'today' ? 'Today' : dt(t.date)}, ${what}` : what));
  }
  function results() {
    const s = S.state(), k = q.trim().toLowerCase();
    const all = s.transactions.filter(t => t.date && (!monthFilter || M.monthOf(t.date) === monthFilter) && (!acctFilter || t.account_id === acctFilter || t.to_account_id === acctFilter) &&
      (!k || [t.merchant, t.note, t.reference, t.amount, nameOf(s.categories, t.category_id), ...s.ious.filter(i => i.txn_id === t.id || i.id === t.iou_id).map(i => i.person)].join(' ').toLowerCase().includes(k))).sort(byDate);
    let day = '', out = '';
    all.slice(0, shown).forEach(t => { if (t.date !== day) { out += `<h2 class="day">${t.date === today() ? 'Today' : t.date === M.addDays(today(), -1) ? 'Yesterday' : dt(t.date, { weekday: 'long', month: 'long', day: 'numeric' })}</h2>`; day = t.date; } out += txRow(s, t); });
    return (out || `<p class="soft empty">${k || acctFilter || monthFilter ? 'Nothing matches.' : 'Tap plus to log your first transaction.'}</p>`) + (all.length > shown ? '<button class="btn alt" data-do="more">Show more</button>' : '');
  }
  function activity() {
    const s = S.state(), months = [...new Set(s.transactions.filter(t => t.date).map(t => M.monthOf(t.date)))].sort().reverse();
    return `<div class="page"><h1 class="title">Activity</h1><label class="search">${svg('search')}<input id="q" type="search" placeholder="Search" aria-label="Search" value="${esc(q)}"></label><div class="chips"><select id="mf" aria-label="Month">${options(months.map(m => [m, mName(m)]), monthFilter, 'All time')}</select><select id="af" aria-label="Account">${acctOpts(s, acctFilter, 'All accounts')}</select></div><div id="results">${results()}</div></div>`;
  }

  /* ---------- Accounts: a stack of cards, and the total by month ---------- */
  const CARD = 178, EDGE = 54;
  const place = (list, open) => { let below = 0; return list.map((a, i) => !open ? i * EDGE : a.id === open ? 0 : CARD + 10 + EDGE * below++); };
  const stackH = (n, open) => !open ? (n - 1) * EDGE + CARD : n < 2 ? CARD : CARD + 10 + (n - 2) * EDGE + CARD;
  function accounts() {
    const s = S.state(), t = today(), cm = M.monthOf(t), list = s.accounts.filter(live), first = list.map(a => M.monthOf(a.opening_date || t)).sort()[0] || cm, ms = [];
    for (let i = 5; i >= 0; i--) { const m = M.addMonths(cm, -i); if (m >= first) ms.push(m); }
    if (!ms.includes(pick)) pick = cm; if (!list.some(a => a.id === lift)) lift = '';
    const end = m => m === cm ? t : M.dayIn(m, 31), bal = m => M.balances(s, end(m)), sum = b => list.reduce((a, x) => a + b[x.id], 0), tot = ms.map(m => sum(bal(m))), max = Math.max(1, ...tot.map(Math.abs));
    const now = bal(pick), prevM = M.addMonths(pick, -1), total = sum(now), diff = prevM >= first ? total - sum(bal(prevM)) : null, y = place(list, lift);
    const sub = diff === null ? (pick === cm ? '' : 'Your first month here.') : diff ? `<span class="ink">${diff > 0 ? 'Up' : 'Down'} ${whole(Math.abs(diff))}</span> since ${monthOnly(prevM)}.` : `Same as ${monthOnly(prevM)}.`;
    return `<div class="page">${hero(pick === cm ? 'Total after card debt' : `Total on ${dt(end(pick), { month: 'long', day: 'numeric' })}`, total, sub, '<button class="btn slim" data-do="reconcile">Check</button>')}
      <div class="stack" style="height:${stackH(list.length, lift)}px">${list.map((a, i) => {
        const bg = paint(a, i), k = lastCheck(s, a.id), none = a.opening_date && a.opening_date > end(pick), b = a.type === 'card' && pick === cm ? M.cardBill(s, a, t) : null;
        const say = pick !== cm ? '' : (b && b.billLeft > 0 ? `${fmt(b.billLeft)} due ${dt(b.due)}. ` : b ? `Next bill closes ${dt(b.nextClose)}. ` : '') + (k ? (k.gap ? `Off by ${fmt(Math.abs(M.c(k.gap)))} on ${dt(k.date)}.` : `Matched ${dt(k.date)}.`) : 'Not checked yet.');
        return `<div class="bank" data-bank="${esc(a.id)}" style="top:${y[i]}px;background:${bg};color:${inkOn(bg)}"><button data-do="lift" data-id="${esc(a.id)}" aria-expanded="${a.id === lift}"><span class="clip">${esc(a.name)}</span><b>${none ? 'Not open' : fmt(now[a.id])}</b></button><div class="row"><span>${say}</span><button class="det" data-do="account" data-id="${esc(a.id)}">Details</button></div></div>`;
      }).join('')}</div>
      ${ms.length > 1 ? `<div class="months" role="group" aria-label="Month">${ms.map((m, i) => `<button data-do="pick" data-id="${m}" aria-pressed="${m === pick}" aria-label="${mName(m)}"><i style="height:${Math.max(3, Math.abs(tot[i]) / max * 116)}px${tot[i] < 0 ? ';background:var(--red)' : ''}"></i>${dt(m + '-01', { month: 'short' })}</button>`).join('')}</div>` : ''}
      <button class="btn alt" data-do="acct-edit" data-id="">Add account</button></div>`;
  }
  /* Slide the cards in place so the move animates */
  function liftCard(id) {
    lift = lift === id ? '' : id; const list = S.state().accounts.filter(live), y = place(list, lift), box = main.querySelector('.stack'); if (!box) return;
    box.style.height = stackH(list.length, lift) + 'px'; box.querySelectorAll('.bank').forEach((e, i) => { e.style.top = y[i] + 'px'; e.firstChild.setAttribute('aria-expanded', e.dataset.bank === lift); });
  }
  function reconcile() {
    const s = S.state(), b = M.balances(s, today()); Sh = { b };
    show('Check balances', `<p class="soft">Open each bank app and type what it shows. Skip any account you like.</p><form data-form="reconcile">${s.accounts.filter(live).map(a => { const card = a.type === 'card'; return `<div class="set" data-acct="${esc(a.id)}"><div class="row say"><b class="clip">${esc(a.name)}</b><span class="soft">App shows ${card ? fmt(-b[a.id]) + ' owed' : fmt(b[a.id])}</span></div>${field(card ? 'You owe' : 'Bank shows', `<input name="${esc(a.id)}" data-rec="${esc(a.id)}" inputmode="decimal" placeholder="0" autocomplete="off">`)}<div class="res"></div></div>`; }).join('')}<p class="err" id="err" role="alert"></p><div class="foot"><button class="btn">Save checks</button></div></form>`, 'full');
  }
  const recGap = (a, v) => M.c(a.type === 'card' ? -v : v) - Sh.b[a.id];
  function recLine(el) {
    const a = S.state().accounts.find(x => x.id === el.dataset.rec), v = num(el.value), out = el.closest('.set').querySelector('.res'); if (!el.value.trim() || isNaN(v)) { out.innerHTML = ''; return; }
    const g = recGap(a, v), was = out.querySelector('select'), keep = was ? was.value : 'look';
    out.innerHTML = g ? `<p class="say"><b class="red">${fmt(Math.abs(g))} ${g < 0 ? 'less' : 'more'} than the app.</b> ${g < 0 ? 'Look for a missed payment, fee or transfer.' : 'Look for missed income, a refund or interest.'}</p>${field('Then', `<select name="fix:${esc(a.id)}">${options([['look', 'I will look for it'], ['fix', 'Fix the balance']], keep)}</select>`)}` : '<p class="say green"><b>Matches</b></p>';
  }

  /* ---------- Goals: every category you save into ---------- */
  function goals() {
    const s = S.state(), t = today(), cm = M.monthOf(t); month = cm;
    const cats = M.categories(s, t, cm), list = s.categories.filter(k => live(k) && k.kind === 'save').map(k => { const n = M.at(cats, k.id, cm); return { k, n, g: M.goal(k, n, cm) }; }), need = list.reduce((a, x) => a + x.g.need, 0);
    const row = ({ k, n, g }) => `<button class="goal" data-do="cat" data-id="${esc(k.id)}"><span class="row"><span class="grow"><b class="clip">${esc(k.name)}</b><small>${g.type === 'balance' && g.target ? `${fmt(n.available)} of ${fmt(g.target)}` : fmt(n.available) + ' saved'}</small><small>${goalText(k, g)}</small></span>${g.type === 'balance' && g.target ? `<strong>${g.pct}%</strong>` : ''}</span>${g.type === 'balance' && g.target ? `<i><i style="width:${g.pct}%"></i></i>` : ''}</button>`;
    const part = (name, l) => l.length ? `<section>${head(name)}${l.map(row).join('')}</section>` : '';
    return `<div class="page">${hero('Saved in goals', list.reduce((a, x) => a + x.n.available, 0), !list.length ? '' : need ? `<span class="ink">${fmt(need)} to add</span> in ${monthOnly(cm)}.` : `Every goal has its money for ${monthOnly(cm)}.`, '<button class="btn slim" data-do="goal-new">New goal</button>')}
      ${part('Yearly', list.filter(x => x.k.goal_repeat))}${part('General', list.filter(x => !x.k.goal_repeat))}${list.length ? '' : '<p class="soft empty">Add a goal for each yearly expense, such as insurance, and for anything else you save toward.</p>'}</div>`;
  }

  /* ---------- IOUs ---------- */
  function iousPage() {
    const s = S.state(), all = M.ious(s, today()), ppl = M.people(s, today()), done = all.filter(i => !i.left).sort(byDate).slice(0, 12);
    return `<div class="page">${hero('Owed to you', ppl.owesMe, ppl.iOwe ? `<span class="ink">You owe ${fmt(ppl.iOwe)}.</span>` : 'You owe nobody.', '<button class="btn slim" data-do="iou-new">Add IOU</button>')}
      <section>${head('Open')}${ppl.list.map(p => line(esc(p.name), owes(p), `data-do="person" data-id="${esc(p.name)}"`, esc(p.items.map(i => i.note).filter(Boolean).join(', ') || (p.items.length > 1 ? p.items.length + ' IOUs' : dt(p.items[0].date))))).join('') || '<p class="soft empty">No open IOUs.</p>'}</section>
      ${done.length ? `<section>${head('Settled')}${done.map(i => line(esc(i.person), `<span class="soft">${i.forgiven ? 'Written off' : fmt(i.total)}</span>`, '', esc([i.note, dt(i.date)].filter(Boolean).join(', ')))).join('')}</section>` : ''}</div>`;
  }

  /* ---------- Reports: each graph states its finding first ---------- */
  function reports() {
    const s = S.state(), t = today(), cm = M.monthOf(t); if (month > cm) month = cm;
    const r = M.monthReport(s, month, t), p = M.pace(s, month, t), b = M.burn(s, t), mv = M.moves(s, month, t), first = M.firstMonth(s, t), name = monthOnly(month), prev = monthOnly(p.prev);
    const near = p.was && Math.abs(p.spent - p.was) / p.was < .03, less = p.spent < p.was;
    const h = !p.spent ? `No spending in ${name} yet.` : !p.old ? (p.now ? `You have spent ${whole(p.spent)} so far.` : `You spent ${whole(p.spent)} in ${name}.`) : near ? (p.now ? `You are on the same pace as ${prev}.` : `You spent about the same as ${prev}.`) : p.now ? `You are spending ${less ? 'slower' : 'faster'} than ${prev}.` : `You spent ${less ? 'less' : 'more'} than in ${prev}.`;
    const top = Math.max(1, ...p.cur, ...(p.old || [])), days = Math.max(M.lastDay(month), p.old ? p.old.length : 0), X = i => i / (days - 1) * 100, Y = v => 100 - Math.max(0, v) / top * 100, pts = a => a.map((v, i) => `${X(i).toFixed(2)},${Y(v).toFixed(2)}`).join(' '), li = p.cur.length - 1;
    const graph = p.spent || p.old ? `<div class="graph" role="img" aria-label="${esc(h)}"><svg viewBox="0 0 100 100" preserveAspectRatio="none">${p.old ? `<polyline class="was" points="${pts(p.old)}"/>` : ''}<polyline points="${pts(p.cur)}"/></svg><i style="left:${X(li)}%;top:${Y(p.cur[li])}%"></i></div><div class="row soft tiny"><span>Day 1</span><span><span class="ink">${name}</span>${p.old ? ` and ${prev}` : ''}</span></div>` : '';
    let burn = '';
    if (b) {
      const d = b.half, end = b.left[b.left.length - 1], word = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
      burn = `<section><h2 class="say2">${d === 0 ? 'Half your pay is gone on payday.' : d > 0 ? `Half your pay is gone ${word[d] || d} day${d === 1 ? '' : 's'} after payday.` : `You still have ${Math.round(end * 100)}% of your pay by the next payday.`}</h2><div class="burn" role="img" aria-label="Pay left each day after payday">${b.left.map((v, i) => `<i class="${i === d ? 'on' : d < 0 || i < d ? 'mid' : ''}" style="height:${Math.max(2, Math.min(100, v * 100))}%"></i>`).join('')}</div><div class="row soft tiny"><span>Payday</span><span>Day ${b.left.length - 1}</span></div><p class="soft tiny">${b.periods === 1 ? 'From your last pay period.' : `Average of your last ${b.periods} pay periods.`}</p></section>`;
    }
    const ks = []; for (let i = 5; i >= 0; i--) { const m = M.addMonths(month, -i); if (m >= first) ks.push([m, M.monthReport(s, m, t)]); } const km = Math.max(1, ...ks.map(x => Math.abs(x[1].kept)));
    const kept = `<section><h2 class="say2">${r.kept < 0 ? `You spent ${whole(-r.kept)} more than you earned.` : `You kept ${whole(r.kept)}${p.now ? ' so far' : ''}.`}</h2><div class="row trio"><span><small>Income</small><b>${whole(r.income)}</b></span><span><small>Spent</small><b>${whole(r.spent)}</b></span>${r.income > 0 ? `<span><small>Kept</small><b>${Math.round(r.kept / r.income * 100)}%</b></span>` : ''}</div>${ks.length > 1 ? `<div class="months low">${ks.map(([m, x]) => `<span class="${m === month ? 'on' : ''}"><i style="height:${Math.max(3, Math.abs(x.kept) / km * 80)}px${x.kept < 0 ? ';background:var(--red)' : ''}"></i>${dt(m + '-01', { month: 'short' })}</span>`).join('')}</div>` : ''}</section>`;
    const moves = mv && mv.length ? `<section>${head('Biggest moves')}<p class="soft">Against your usual${p.now ? ' by this day' : ''}</p>${mv.slice(0, 4).map(x => line(esc(nameOf(s.categories, x.id) || 'No category'), `<span class="${x.diff > 0 ? 'red' : 'green'}">${x.diff > 0 ? '+' : ''}${whole(x.diff)}</span>`, `data-do="spent" data-id="${esc(x.id)}"`)).join('')}</section>` : '';
    const rows = Object.entries(r.by).sort((a, z) => z[1] - a[1]), max = Math.max(1, ...rows.map(x => x[1]));
    const went = rows.length ? `<section>${head('Where it went')}<div class="bars">${rows.map(([id, v]) => { const row = `<span class="clip">${esc(nameOf(s.categories, id) || 'No category')}</span><b>${fmt(v)}</b>`; return `<button class="bar" data-do="spent" data-id="${esc(id)}"><span class="in">${row}</span><span class="in lit" aria-hidden="true" style="clip-path:inset(0 ${100 - Math.max(0, v / max * 100)}% 0 0)">${row}</span></button>`; }).join('')}</div></section>` : '';
    return `<div class="page">${monthHead(cm)}<h1 class="title">${h}</h1>${p.old && p.spent ? `<p class="soft"><span class="ink">${whole(p.spent)}${p.now ? ' so far' : ''}.</span> ${p.now ? `By this day in ${prev} you had spent` : `In ${prev} you spent`} ${whole(p.was)}.</p>` : p.old ? '' : '<p class="soft">Comparisons start after your first full month.</p>'}${graph}${burn}${kept}${moves}${went}<p class="soft tiny gap">Shared bills count your share only. Transfers and repayments stay out.${r.fixes ? ` Balance fixes: ${fmt(r.fixes)}.` : ''}</p></div>`;
  }
  const catTx = (s, id, m) => s.transactions.filter(x => x.date && M.monthOf(x.date) === m && (x.category_id || '') === id && ['expense', 'refund', 'friend_paid', 'repay_in'].includes(x.type)).sort(byDate);
  function spent(id) { const s = S.state(), r = M.monthReport(s, month, today()); show(nameOf(s.categories, id) || 'No category', `<p class="big">${fmt(r.by[id] || 0)}</p><p class="soft">Spent in ${mName(month)}</p><div class="gap">${catTx(s, id, month).map(x => txRow(s, x, true)).join('')}</div>`, 'half'); }


  /* ---------- Setup ---------- */
  function setup() {
    const s = S.state(), u = (S.cfg || {}).url || '', info = (a, b) => `<div class="f"><span>${a}</span><b class="clip">${b}</b></div>`;
    return `<div class="page"><h1 class="title">Setup</h1>${oldScript() ? '<p class="note"><b>Update your Google script.</b> Paste the new Code.gs over the old one, save, then choose Deploy, Manage deployments, the pencil, New version, Deploy.</p>' : ''}
      <section>${head('Google Sheet')}<div class="set">${info('Status', S.demo ? 'Sample data' : S.error ? '<span class="red">Problem</span>' : 'Connected')}${S.demo ? '' : info(S.queue.length ? `${S.queue.length} waiting to send` : 'Last update', S.at ? new Date(S.at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : 'Never')}${u ? info('App address', esc(u.replace(/^https:\/\/script\.google\.com\/macros\/s\//, '').replace(/^(.{5}).*(.{8})$/, '$1…$2'))) : ''}${S.info.version ? info('Script version', esc(S.info.version)) : ''}</div>${S.error ? `<p class="err">${esc(S.error.message)}</p>` : ''}<div class="row two"><button class="btn alt" data-do="reconnect">${S.demo ? 'Connect your sheet' : 'Change address'}</button>${S.demo ? '' : '<button class="btn" data-do="sync">Update now</button>'}</div></section>
      <section>${head('Gemini key', `<span class="soft">${S.info.gemini ? 'Saved' : 'Not set'}</span>`)}<form data-form="key"><div class="set">${field('New key', '<input name="key" type="password" autocomplete="off" placeholder="Paste here">')}</div><p class="soft tiny">Get a free key at aistudio.google.com/apikey. It goes to your Google script. This phone doesn't keep it.</p><p class="err" role="alert"></p><button class="btn alt">Test and save key</button></form></section>
      <section>${head('Paydays')}<form data-form="pay"><div class="set">${field('Days', `<input name="days" autocomplete="off" value="${esc(s.settings.pay_days || '12,27')}">`)}${field('On a weekend', `<select name="rule">${options([['friday', 'Friday before'], ['monday', 'Monday after'], ['same', 'Same day']], s.settings.weekend_rule || 'friday')}</select>`)}</div><p class="err" role="alert"></p><button class="btn alt">Save paydays</button></form></section>
      <section><button class="btn ${S.demo ? 'alt' : 'del'}" data-do="off">${S.demo ? 'Leave sample data' : 'Disconnect this phone'}</button></section></div>`;
  }
  function welcome() {
    return `<div class="welcome"><h1>Pocket</h1><p class="soft">Connect your Google Sheet. The setup guide gives you the address and passcode.</p><form data-form="connect"><div class="set">${field('App address', `<input name="url" type="url" autocomplete="off" autocapitalize="off" placeholder="Ends in /exec" value="${esc((S.cfg || {}).url)}" required>`)}${field('Passcode', '<input name="pass" type="password" autocomplete="current-password" required>')}${field('Gemini key', '<input name="key" type="password" autocomplete="off" placeholder="Optional">')}</div><p class="err" id="err" role="alert"></p><button class="btn">Connect</button></form><button class="btn alt" data-do="demo">Try sample data</button>${S.cfg && S.data ? '<button class="btn alt" data-do="back">Go back</button>' : ''}</div>`;
  }

  /* ---------- Frame ---------- */
  const PAGES = { home, budget, activity, accounts, goals, reports, ious: iousPage, setup };
  const NAV = [['home', 'Home', 'home'], ['budget', 'Budget', 'lines'], ['log', 'Log', 'plus'], ['activity', 'Activity', 'activity'], ['more', 'More', 'more']];
  function render() {
    const ready = S.data && (S.cfg || S.demo) && !render.connect; nav.hidden = !ready; nav.className = 'glass' + (nav.classList.contains('min') ? ' min' : '');
    if (!ready) { if (!main.querySelector('[data-form=connect]')) main.innerHTML = welcome(); return; }
    const f = document.activeElement, typing = f && main.contains(f) && f.matches('input, select');
    if (typing && f.id === 'q') $('#results').innerHTML = results(); else if (!(typing && tab === 'setup')) main.innerHTML = PAGES[tab]();
    const on = Math.max(0, NAV.findIndex(n => n[0] === tab)), i = NAV.some(n => n[0] === tab) ? on : 4;
    if (!nav.firstChild) nav.innerHTML = '<i class="lens"></i>' + NAV.map(([id, n, k]) => id === 'log' ? `<button class="log" data-do="log" aria-label="Log a transaction"><i>${svg(k)}</i></button>` : `<button data-do="${id === 'more' ? 'menu' : 'go'}" data-id="${id}">${svg(k)}<span class="lab">${n}</span></button>`).join('');
    nav.style.setProperty('--i', i); nav.querySelectorAll('button').forEach((b, k) => k === i ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  }
  let lastY = 0; addEventListener('scroll', () => { const y = Math.max(0, scrollY); if (Math.abs(y - lastY) < 8) return; nav.classList.toggle('min', y > lastY && y > 80); lastY = y; }, { passive: true });


  /* ---------- Swipe left or right between Home, Budget and Activity ---------- */
  const TABS = ['home', 'budget', 'activity']; let pan = null;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const slide = (x, ms) => { main.style.transition = ms ? `transform ${ms}ms cubic-bezier(.32,.72,0,1), opacity ${ms}ms` : 'none'; main.style.transform = x ? `translateX(${x}px)` : ''; main.style.opacity = x ? 1 - Math.min(.5, Math.abs(x) / innerWidth) : ''; };
  main.addEventListener('touchstart', e => { const x = e.touches[0].clientX; pan = e.touches.length === 1 && TABS.includes(tab) && !nav.hidden && x > 24 && x < innerWidth - 24 && !e.target.closest('input, select') ? { x, y: e.touches[0].clientY, d: 0, t: e.timeStamp, on: false } : null; }, { passive: true });
  main.addEventListener('touchmove', e => {
    if (!pan) return; const dx = e.touches[0].clientX - pan.x, dy = e.touches[0].clientY - pan.y;
    if (!pan.on) { if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { pan = null; return; } if (Math.abs(dx) < 12 || Math.abs(dx) < Math.abs(dy) * 1.4) return; pan.on = true; }
    if (e.cancelable) e.preventDefault(); pan.d = dx; const stuck = !TABS[TABS.indexOf(tab) + (dx < 0 ? 1 : -1)]; slide(calm.matches ? 0 : stuck ? dx / 5 : dx);
  }, { passive: false });
  const panEnd = e => {
    if (!pan) return; const p = pan; pan = null; if (!p.on) return; swallow = true; setTimeout(() => { swallow = false; }, 80);
    const to = TABS[TABS.indexOf(tab) + (p.d < 0 ? 1 : -1)], fast = Math.abs(p.d) / Math.max(1, e.timeStamp - p.t) > .4;
    if (e.type === 'touchcancel' || !to || Math.abs(p.d) < (fast ? 30 : innerWidth * .28)) { slide(0, 220); return; }
    const from = p.d < 0 ? 1 : -1; act.go(to); if (calm.matches) { slide(0); return; } slide(from * innerWidth * .5); main.offsetWidth; slide(0, 280);
  };
  main.addEventListener('touchend', panEnd); main.addEventListener('touchcancel', panEnd);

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
    const s = S.state(), t = today(), p = M.people(s, t), n = s.categories.filter(k => live(k) && k.kind === 'save').length, item = (go, name, sub) => `<button ${go}><span>${name}</span><small>${sub}</small></button>`, page = id => `data-do="page" data-id="${id}"`;
    show('More', `<div class="menu">${item(page('accounts'), 'Accounts', s.accounts.filter(live).length)}${item(page('goals'), 'Goals', n || '')}${item(page('ious'), 'IOUs', p.list.length ? p.list.length + ' open' : '')}${item(page('reports'), 'Reports', '')}${item('data-do="reconcile"', 'Check balances', '')}${item(page('setup'), 'Setup', oldScript() ? 'Update needed' : '')}</div>`);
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
  const wide = v => Math.max(1.2, String(v).length * .5 + .4) + 'em';
  function logForm(msg) {
    const s = S.state(), T = F.type, fixed = FIXED.includes(T), locked = fixed || F.edit && F.link.length > 0, u = k => F.unsure.includes(k) ? 'check' : '', friend = T === 'friend_paid';
    const names = [...new Set(s.ious.map(i => i.person))], others = F.splits.reduce((a, x) => a + (num(x.amount) || 0), 0), open = sheet.querySelector('details') ? sheet.querySelector('details').open : !!(F.reference || F.note) && F.edit;
    const kind = friend ? 'expense' : T, who = { transfer: 'From', income: 'Into', refund: 'Back into', repay_in: 'Into', borrow: 'Into' }[T] || 'Paid with';
    show(F.edit ? 'Edit' : 'Log', `<form data-form="log">${locked ? `<p class="soft">${TYPES[T]}</p>` : `<div class="seg" role="group" aria-label="Type">${['expense', 'income', 'transfer', 'refund'].map(k => `<button type="button" data-do="type" data-id="${k}" aria-pressed="${k === kind}">${TYPES[k]}</button>`).join('')}</div>`}
      <label class="amount ${u('amount')}"><span>₱</span><input data-f="amount" aria-label="Amount" inputmode="decimal" placeholder="0" autocomplete="off" style="width:${wide(F.amount)}" value="${esc(F.amount)}"></label>
      ${F.edit ? '' : `<label class="shot">${svg('shot')}<span id="scan">Fill from a screenshot</span><input id="file" type="file" accept="image/*" ></label>`}
      ${msg ? `<p class="note">${esc(msg)}</p>` : ''}
      <div class="set">${field(who, `<select data-f="account_id">${acctOpts(s, friend ? FRIEND : F.account_id, friend ? undefined : NONE, T === 'expense' && !locked || friend ? [[FRIEND, 'A friend paid']] : [])}</select>`, u('account_id'))}
      ${friend ? field('Who paid', `<input data-f="person" list="names" placeholder="Name" autocomplete="off" value="${esc(F.person)}">`) : ''}${T === 'transfer' ? field('To', `<select data-f="to_account_id">${acctOpts(s, F.to_account_id, NONE)}</select>`, u('to_account_id')) : ''}
      ${['expense', 'refund', 'friend_paid'].includes(T) ? field('Category', `<select data-f="category_id">${catOpts(s, F.category_id, NONE)}</select>`, u('category_id')) : ''}
      ${fixed ? '' : field(T === 'transfer' ? 'Label' : T === 'income' ? 'From' : 'Merchant', `<input data-f="merchant" placeholder="Optional" autocomplete="off" value="${esc(F.merchant)}">`, u('merchant'))}${field('Date', `<input data-f="date" type="date" max="${today()}" value="${esc(F.date)}">`, u('date'))}</div>
      ${T === 'expense' ? `<div class="set">${F.splits.map((x, i) => `<div class="f"><input class="left" data-split="${i}" data-k="person" list="names" placeholder="Name" aria-label="Name" autocomplete="off" value="${esc(x.person)}"><input data-split="${i}" data-k="amount" inputmode="decimal" placeholder="Owes you" aria-label="Share" autocomplete="off" value="${esc(x.amount)}"><button type="button" class="rm" data-do="split-del" data-id="${i}" aria-label="Remove">${svg('x')}</button></div>`).join('')}
        <div class="f"><button type="button" class="link grow" data-do="split-add">${svg('adduser')} ${F.splits.length ? 'Add another' : 'Split with a friend'}</button>${F.splits.length ? '<button type="button" class="link" data-do="split-even">Split evenly</button>' : ''}</div></div>${F.splits.length ? `<p class="soft" id="mine">Your share: ${plain(M.c((num(F.amount) || 0) - others))}</p>` : ''}` : ''}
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
    const s = S.state(), t = today(), cm = M.monthOf(t), k = s.categories.find(x => x.id === id), cats = M.categories(s, t, month), n = M.at(cats, id, month), left = M.toAssign(s, t), need = -n.available, past = month < cm, g = M.goal(k, n, month); Sh = { id };
    const best = left >= need ? '' : (s.categories.filter(x => live(x) && x.id !== id && M.at(cats, x.id, month).available >= need).sort((a, b) => (a.kind === 'save') - (b.kind === 'save') || M.at(cats, b.id, month).available - M.at(cats, a.id, month).available)[0] || {}).id;
    const cover = need > 0 && !past ? `<form data-form="cover"><div class="set">${field('Cover from', `<select name="from">${spare(s, cats, id, true, best || '')}</select>`)}</div><p class="err" id="err" role="alert"></p><button class="btn">Cover ${fmt(need)}</button></form>` : '';
    if (over) return show(k.name, `<p class="big red">${fmt(n.available)}</p><p class="soft">You went over by ${fmt(need)}. Pick the category that covers it.</p>${cover}<button class="btn alt" data-do="close">Decide later</button>`);
    const list = catTx(s, id, month), have = n.carry + n.assigned, w = need > 0 ? 0 : g.type === 'balance' ? g.pct : have > 0 ? Math.min(100, n.available / have * 100) : 0;
    show(k.name, `<p class="big ${need > 0 ? 'red' : ''}">${fmt(n.available)}</p><p class="soft">${goalText(k, g)}${g.type === 'balance' && g.target ? `, ${fmt(g.target)} in all` : ''}</p><div class="meter"><i style="width:${w}%"></i></div>${g.need > 0 && !past ? `<p><b>${fmt(g.need)} more</b> <span class="soft">this month keeps you on track.</span></p>` : ''}${cover}
      ${past ? '' : `<div class="acts"><button class="btn" data-do="assign">Assign</button><button class="btn alt" data-do="move">Move</button><button class="btn alt" data-do="cat-edit" data-id="${esc(id)}">Edit goal</button></div>`}
      <div class="row trio"><span><small>Carried in</small><b>${whole(n.carry)}</b></span><span><small>Assigned</small><b>${whole(n.assigned)}</b></span><span><small>Used</small><b>${whole(-n.activity)}</b></span></div>
      ${head(monthOnly(month))}${list.map(x => txRow(s, x, true)).join('') || '<p class="soft empty">Nothing yet.</p>'}`, 'half');
  }
  function assignSheet() { const s = S.state(), id = Sh.id, n = M.at(M.categories(s, today(), month), id, month), v = n.assigned / 100; show('Assign to ' + nameOf(s.categories, id), `<form data-form="assign"><label class="amount"><span>₱</span><input name="amount" data-w aria-label="Assigned this month" inputmode="decimal" autocomplete="off" style="width:${wide(v)}" value="${v}"></label><p class="soft">Total for ${mName(month)}. ${fmt(M.toAssign(s, today()))} left to assign.</p><button class="btn">Save amount</button></form>`); Sh = { id }; }
  function moveSheet() { const s = S.state(), id = Sh.id, cats = M.categories(s, today(), month); show('Move from ' + nameOf(s.categories, id), `<form data-form="move"><label class="amount"><span>₱</span><input name="amount" data-w aria-label="Amount" inputmode="decimal" placeholder="0" autocomplete="off"></label><p class="soft">${fmt(M.at(cats, id, month).available)} available</p><div class="set">${field('To', `<select name="to">${spare(s, cats, id, false, '')}</select>`)}</div><p class="err" id="merr" role="alert"></p><button class="btn">Move money</button></form>`); Sh = { id }; }
  const moveRow = (from, to, amount, source) => put('budget', { id: uid('bud'), month, from_category_id: from, to_category_id: to, amount, source });
  function catEdit(id, D) {
    const s = S.state(), old = s.categories.find(x => x.id === id), k = { kind: 'spend', group: '', ...old, ...D }; Sh = { id };
    const save = k.kind === 'save', type = save ? (k.goal_type === 'balance' ? (k.goal_mode || (k.goal_date ? 'date' : 'pace')) : k.goal_mode || (k.goal_type || Number(k.target) ? 'add' : 'date')) : k.goal_type === 'add' ? 'add' : 'refill';
    const amount = (label, name, v, ph) => field(label, `<input name="${name}" inputmode="decimal" autocomplete="off" placeholder="${ph || 'None'}" value="${esc(v || '')}">`);
    show(old ? 'Edit category' : save ? 'New goal' : 'Add category', `<form data-form="cat"><div class="set">${field('Name', `<input name="name" autocomplete="off" placeholder="${save ? 'Car insurance' : 'Pets'}" value="${esc(k.name)}">`)}${field('Group', `<input name="group" list="grps" autocomplete="off" placeholder="${save ? 'Later' : 'Daily'}" value="${esc(k.group)}">`)}${field('Type', `<select name="kind" data-cat>${options([['bill', 'Bill to pay'], ['spend', 'Everyday spending'], ['save', 'Goal to save for']], k.kind)}</select>`)}</div><datalist id="grps">${groups(s).map(g => `<option value="${esc(g.name)}">`).join('')}</datalist>
      <h2>Goal</h2><div class="set">${save ? field('Plan', `<select name="goal_mode" data-cat>${options([['date', 'Reach a total by a month'], ['pace', 'Reach a total at my pace'], ['add', 'Add an amount every month']], type)}</select>`) + amount(type === 'add' ? 'Add each month' : 'Total', 'target', k.target) + (type === 'date' ? field('Needed by', `<input name="goal_date" type="month" placeholder="2027-03" min="${M.monthOf(today())}" value="${esc(k.goal_date || '')}">`) + field('Every year', `<select name="goal_repeat">${options([['', 'No'], ['1', 'Yes, start again']], k.goal_repeat ? '1' : '')}</select>`) : type === 'pace' ? amount('Add each month', 'goal_monthly', k.goal_monthly) : '')
        : field('Plan', `<select name="goal_mode">${options([['refill', 'Refill up to'], ['add', 'Set aside another']], type)}</select>`) + amount('Amount each month', 'target', k.target) + field('Due day', `<input name="due_day" inputmode="numeric" placeholder="None" autocomplete="off" value="${esc(k.due_day || '')}">`)}</div><p class="soft tiny">${save ? (type === 'date' ? 'The app splits what is left over the months you have.' : '') : 'Refill counts what is left from last month. Set aside asks for the full amount again. Use 31 for month end.'}</p><p class="err" id="err" role="alert"></p><button class="btn">Save</button></form>${old ? '<button class="btn del" data-do="cat-off">Remove category</button>' : ''}`);
  }
  function autoSheet() {
    const s = S.state(), r = M.autoAssign(s, today(), month); Sh = { plan: r.plan };
    show('Auto-assign', r.plan.length ? `<p class="soft">Overspending and bills due before payday come first. Goals come last.</p><div class="gap">${r.plan.map(p => line(esc(nameOf(s.categories, p.id)), fmt(p.amount), '', p.short ? `${fmt(p.short)} short` : '')).join('')}</div><p class="soft">${fmt(r.left)} stays unassigned.</p><div class="foot"><button class="btn" data-do="auto-go">Assign ${fmt(r.plan.reduce((a, p) => a + p.amount, 0))}</button></div>`
      : `<p>${M.toAssign(s, today()) <= 0 ? 'You have no money left to assign. Log your pay first, or move money between categories.' : 'Every category has its money. Add a goal to a category to use auto-assign.'}</p>`, 'full');
  }

  /* ---------- IOU sheets ---------- */
  function person(name) {
    const s = S.state(), p = M.people(s, today()).list.find(x => x.name.toLowerCase() === String(name).toLowerCase()); if (!p) { close(); return; }
    const pay = (dir, total) => `<h2>${dir === 'in' ? 'They paid you back' : 'You paid them back'}</h2><form data-form="settle" data-dir="${dir}"><div class="set">${field('Amount', `<input name="amount" inputmode="decimal" autocomplete="off" value="${total / 100}">`)}${field(dir === 'in' ? 'Into' : 'Paid with', `<select name="account">${acctOpts(s, '', NONE)}</select>`)}${field('Date', `<input name="date" type="date" max="${today()}" value="${today()}">`)}</div><p class="err" role="alert"></p><button class="btn">Record repayment</button></form>`;
    show(p.name, `${p.items.map(i => `<div class="line"><span class="grow"><b class="clip">${esc(i.note || (i.direction === 'i_owe' ? 'You owe' : 'Owes you'))}</b><small>${dt(i.date)}${i.paid ? ', ' + fmt(i.paid) + ' repaid' : ''}</small></span><button class="link soft" data-do="forgive" data-id="${esc(i.id)}">Write off</button><span class="num ${i.direction === 'i_owe' ? '' : 'green'}">${i.direction === 'i_owe' ? '−' : '+'}${fmt(i.left)}</span></div>`).join('')}${p.owesMe ? pay('in', p.owesMe) : ''}${p.iOwe ? pay('out', p.iOwe) : ''}`, 'full'); Sh = { p };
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
      <div class="set">${field('Cash moved', `<select name="account">${acctOpts(s, '', 'No, record only')}</select>`)}${dir === 'owed_to_me' ? field('Refills', `<select name="category">${catOpts(s, '', 'Left to assign')}</select>`) : ''}</div><p class="soft tiny">For a shared bill, log the purchase and split it there.</p><p class="err" id="err" role="alert"></p><button class="btn">Save IOU</button></form>`); Sh = { dir };
  }

  /* ---------- Account sheets ---------- */
  function account(id) {
    const s = S.state(), t = today(), a = s.accounts.find(x => x.id === id), b = M.balances(s, t)[id], card = a.type === 'card', k = lastCheck(s, id), list = s.transactions.filter(x => x.date && (x.account_id === id || x.to_account_id === id)).sort(byDate).slice(0, 12);
    let bill = ''; if (card) { const c = M.cardBill(s, a, t); bill = `<div class="gap">${line('This bill', fmt(c.billLeft), '', 'Due ' + dt(c.due))}${line('Next bill', fmt(c.open), '', `Closes ${dt(c.nextClose)}, due ${dt(c.nextDue)}`)}</div>`; }
    show(a.name, `<p class="big">${fmt(card ? -b : b)}</p><p class="soft">${card ? 'You owe. ' : ''}${k ? (k.gap ? `Off by ${fmt(Math.abs(M.c(k.gap)))} on ${dt(k.date)}.` : `Matched your bank ${dt(k.date)}.`) : 'Not checked against your bank yet.'}</p><div class="acts"><button class="btn" data-do="reconcile">Check</button><button class="btn alt" data-do="acct-log" data-id="${esc(id)}">Activity</button><button class="btn alt" data-do="acct-edit" data-id="${esc(id)}">Edit</button></div>${bill}${head('Recent')}${list.map(x => txRow(s, x, true)).join('') || '<p class="soft empty">Nothing yet.</p>'}`, 'half');
  }
  function acctEdit(id, type) {
    const s = S.state(), a = s.accounts.find(x => x.id === id) || { type: 'bank', opening_date: today() }; type = type || a.type; const card = type === 'card';
    show(id ? 'Edit account' : 'Add account', `<form data-form="acct"><div class="set">${field('Name', `<input name="name" autocomplete="off" placeholder="Maya" value="${esc(a.name)}">`)}${field('Type', `<select name="type" id="atype">${options([['bank', 'Bank'], ['ewallet', 'E-wallet'], ['cash', 'Cash'], ['card', 'Credit card'], ['investment', 'Investment']], type)}</select>`)}${field('Card color', `<input name="color" type="color" value="${id ? paint(a, s.accounts.filter(live).indexOf(a)) : '#8FA3B8'}">`)}</div><div class="set">${field(card ? 'What you owed' : 'Opening balance', `<input name="opening" inputmode="decimal" autocomplete="off" value="${a.opening_balance ? (card ? -a.opening_balance : a.opening_balance) : ''}" placeholder="0">`)}${field('As of', `<input name="date" type="date" max="${today()}" value="${esc(a.opening_date)}">`)}</div>
      ${card ? `<div class="set">${field('Cutoff day', `<input name="cutoff" inputmode="numeric" value="${esc(a.cutoff_day || '')}">`)}${field('Day you pay', `<input name="due" inputmode="numeric" value="${esc(a.due_day || '')}">`)}</div><p class="soft tiny">Use 31 for month end.</p>` : ''}<p class="err" id="err" role="alert"></p><button class="btn">Save account</button></form>${id ? '<button class="btn del" data-do="acct-off">Remove account</button>' : ''}`); Sh = { id };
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
      const s = S.state(), d = new FormData(f), name = d.get('name').trim(), kind = d.get('kind'), mode = d.get('goal_mode'), target = num(d.get('target') || 0), pace = num(d.get('goal_monthly') || 0), date = String(d.get('goal_date') || '').trim(), due = String(d.get('due_day') || '').trim();
      if (!name) return fail('Enter a name.');
      if (!(target >= 0)) return fail('Enter the goal amount as a number.');
      if (!(pace >= 0)) return fail('Enter the monthly amount as a number.');
      if (kind === 'save' && mode === 'date' && target && !/^\d{4}-(0[1-9]|1[0-2])$/.test(date)) return fail('Pick the month you need it by, such as 2027-03.');
      if (oldScript() && (kind === 'save' || mode === 'add')) return fail('This goal needs the new Google script. Open Setup for the steps.');
      if (due && !(Number.isInteger(+due) && +due >= 1 && +due <= 31)) return fail('Use a due day from 1 to 31.');
      if (s.categories.some(k => live(k) && k.id !== Sh.id && k.name.toLowerCase() === name.toLowerCase())) return fail('You already have a category with that name.');
      const old = s.categories.find(k => k.id === Sh.id);
      S.commit([put('categories', { ...(old || { id: newSlug(name, s.categories), active: true, sort: Math.max(0, ...s.categories.map(k => +k.sort || 0)) + 1 }), name, group: d.get('group').trim() || (kind === 'save' ? 'Later' : 'Other'), kind, target, due_day: due ? +due : '', goal_type: kind === 'save' && mode !== 'add' ? 'balance' : mode, goal_date: kind === 'save' && mode === 'date' ? date : '', goal_monthly: kind === 'save' && mode === 'pace' ? pace : '', goal_repeat: kind === 'save' && mode === 'date' && d.get('goal_repeat') === '1' })]); close(); toast('Saved');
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
      S.commit([put('accounts', { ...(old || { id: newSlug(name, s.accounts), active: true, sort: Math.max(0, ...s.accounts.map(k => +k.sort || 0)) + 1 }), name, type, color: d.get('color'), opening_balance: type === 'card' ? -o : o, opening_date: date, cutoff_day: type === 'card' ? cut : '', due_day: type === 'card' ? due : '' })]); close(); toast('Account saved');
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
    go(id) { const same = tab === id; tab = id; month = M.monthOf(today()); shown = 60; if (id !== 'activity') { q = ''; acctFilter = monthFilter = ''; } if (document.activeElement) document.activeElement.blur(); render(); scrollTo({ top: 0, behavior: same ? 'smooth' : 'instant' }); nav.classList.remove('min'); },
    page(id) { if (!sheet.hidden) close(); pick = lift = ''; act.go(id); }, menu, why, reconcile, over: id => { month = M.monthOf(today()); catSheet(id, true); }, spent, pick(m) { pick = m; render(); },
    grab() { if (swallow) return; stop > 0 ? snap(0) : close(); },
    month(n) { month = M.addMonths(month, +n); render(); }, hide() { S.hide = !S.hide; render(); }, lift: liftCard, 'goal-new': () => catEdit('', { kind: 'save' }), more() { shown += 100; render(); },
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
    cat: id => catSheet(id), 'cat-edit': id => catEdit(id), auto: autoSheet,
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
  document.addEventListener('click', e => { const b = e.target.closest('[data-do]'); if (!b || !act[b.dataset.do]) return; if (swallow) return; act[b.dataset.do](b.dataset.id, b); });
  document.addEventListener('submit', e => { e.preventDefault(); forms[e.target.dataset.form](e.target); });
  document.addEventListener('input', e => {
    const t = e.target;
    if (t.id === 'q') { q = t.value; shown = 60; $('#results').innerHTML = results(); }
    if (t.id === 'af') { acctFilter = t.value; $('#results').innerHTML = results(); }
    if (t.id === 'mf') { monthFilter = t.value; shown = 60; $('#results').innerHTML = results(); }
    if (t.dataset.rec) recLine(t);
    if (t.dataset.w !== undefined || t.dataset.f === 'amount') t.style.width = wide(t.value);
    if (!F) return;
    if (t.dataset.f === 'account_id' && (t.value === FRIEND) !== (F.type === 'friend_paid')) { F.type = t.value === FRIEND ? 'friend_paid' : 'expense'; F.account_id = t.value === FRIEND ? '' : t.value; if (F.type === 'friend_paid') F.splits = []; logForm(); return; }
    if (t.dataset.f) { F[t.dataset.f] = t.value === FRIEND ? '' : t.value; F.unsure = F.unsure.filter(x => x !== t.dataset.f); t.closest('label').classList.remove('check'); }
    if (t.dataset.split) F.splits[+t.dataset.split][t.dataset.k] = t.value;
    const mine = $('#mine'); if (mine) mine.textContent = 'Your share: ' + plain(M.c((num(F.amount) || 0) - F.splits.reduce((a, x) => a + (num(x.amount) || 0), 0)));
    if (t.dataset.f) { const s = S.state(); $('#match').innerHTML = matchBox(s); $('#save').textContent = saveLabel(s); }
  });
  document.addEventListener('change', e => { if (e.target.id === 'file' && e.target.files[0]) readShot(e.target.files[0]); if (e.target.dataset.cat !== undefined) { const d = Object.fromEntries(new FormData(e.target.form)); d.goal_repeat = d.goal_repeat === '1'; if (e.target.name === 'kind') { delete d.goal_mode; } catEdit(Sh.id, d); } if (e.target.id === 'atype') { const n = sheet.querySelector('[name=name]').value; acctEdit(Sh.id, e.target.value); sheet.querySelector('[name=name]').value = n; } });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !sheet.hidden) close(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - (S.at || 0) > 60000) S.sync(); });
  addEventListener('online', () => S.sync());

  S.onChange = render;
  render(); S.sync();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
