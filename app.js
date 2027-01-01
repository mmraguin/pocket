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
  const num = v => M.calc(v), tidy = v => esc(M.group(v === undefined || v === null ? '' : v));
  const live = r => r.active !== false;


  const svg = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${self.ICONS[k]}</svg>`;
  const TYPES = { expense: 'Spent', income: 'Income', refund: 'Refund', transfer: 'Transfer', friend_paid: 'Friend paid', repay_in: 'Repaid to you', repay_out: 'You repaid', borrow: 'Borrowed', adjust: 'Balance fix' };

  const NONE = 'Pick one', FRIEND = '__friend';

  let tab = 'home', month = M.monthOf(today()), pick = '', lift = '', q = '', acctFilter = '', monthFilter = M.monthOf(today()), kindFilter = '', finding = false, shown = 60, F = null, Sh = null;

  /* Phone: bottom bar and swipe sheets. Tablet: centered sheets. Desktop: side menu and a panel on the right. */
  const roomy = matchMedia('(min-width: 700px)'), desk = matchMedia('(min-width: 1000px)');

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
  const oldScript = () => !S.demo && S.info.version && parseFloat(S.info.version) < 1.3;
  function blocks(s, t) {
    const cm = M.monthOf(t), left = M.toAssign(s, t), cats = M.categories(s, t, cm), w = M.payWindow(s, t), all = s.accounts.filter(live); let out = '';
    const block = (cls, style, a, b, go, note) => `<button class="block ${cls}" style="${style}" ${go}><span class="row"><span>${a}</span>${note ? `<span>${note}</span>` : `<b>${b}</b>`}</span>${note ? `<strong>${b}</strong>` : ''}</button>`;
    all.forEach((a, i) => { if (a.type !== 'card') return; const b = M.cardBill(s, a, t), n = M.daysBetween(t, b.due), bg = paint(a, i); if (b.billLeft > 0 && n <= 3) out += block('tall', `background:${bg};color:${inkOn(bg)}`, esc(a.name) + ' bill', fmt(b.billLeft), `data-do="account" data-id="${esc(a.id)}"`, (n < 0 ? 'Was due ' : 'Due ') + soonDay(b.due)); });
    s.categories.filter(live).forEach(k => { const v = M.at(cats, k.id, cm).available; if (v < 0) out += block('bad', '', `${esc(k.name)} is over`, fmt(v), `data-do="over" data-id="${esc(k.id)}"`); });
    if (left) out += block(left < 0 ? 'bad' : 'white', '', left < 0 ? 'Assigned too much' : 'Left to assign', S.hide ? '₱•••••' : fmt(Math.abs(left)), 'data-do="go" data-id="budget"');
    if (w.pending) out += block('dim', '', 'Payroll not logged yet', 'Log it', 'data-do="log-pay"');
    const due = all.filter(a => !((lastCheck(s, a.id) || {}).date >= w.last));
    if (due.length && s.transactions.length) out += block('dim', '', 'Check your balances', due.length === all.length ? 'Since payday' : `${due.length} left`, 'data-do="reconcile"');
    return out ? `<div class="blocks">${out}</div>` : '';
  }
  const COUNT = ['No', 'One', 'Two', 'Three'];
  /* The greeting gives news when there is some */
  function greeting(s, tl, safe) {
    const t = today(), who = String(s.settings.name || '').trim(), hi = x => esc(who ? `${x}, ${who}` : x), hour = new Date().getHours(), days = M.daysBetween(t, tl.next);
    if (tl.last === t) return hi("It's payday");
    const late = s.accounts.filter(a => live(a) && a.type === 'card').map(a => ({ a, b: M.cardBill(s, a, t) })).find(x => x.b.billLeft > 0 && x.b.due < t);
    if (late) return `${esc(late.a.name)} bill is past due`;
    const soon = tl.list.filter(x => M.daysBetween(t, x.date) <= 1); if (soon.length) return soon.length > 1 ? `${soon.length} bills are due by ${soonDay(soon[soon.length - 1].date)}` : `${esc(soon[0].name)}${soon[0].kind === 'card' ? ' bill' : ''} is due ${soonDay(soon[0].date)}`;
    if (days <= 3) return `${COUNT[days]} day${days === 1 ? '' : 's'} to payday. ${safe.amount > 0 ? "You're on track." : 'Hold off on spending.'}`;
    return hi(hour < 5 ? 'Good evening' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening');
  }
  const eventColor = (s, x) => { if (x.kind !== 'card') return 'var(--ink)'; const all = s.accounts.filter(live), i = all.findIndex(a => a.id === x.id); return paint(all[i], i); };
  function timeline(s, tl) {
    const t = today(), pc = v => (v * 100).toFixed(2) + '%', next = tl.list.find(x => !(x.kind === 'card' && M.daysBetween(t, x.date) <= 3)), mid = tl.now > .36 && tl.now < .64;
    return `<button class="tl" data-do="before" aria-label="${tl.list.length} bill${tl.list.length === 1 ? '' : 's'} before payday on ${longDay(tl.next)}"><span class="row"><span>Payday ${dt(tl.last)}</span>${mid ? '<span class="ink">Today</span>' : ''}<span>Payday ${dt(tl.next)}</span></span>
      <span class="track"><i class="done" style="width:${pc(tl.now)}"></i><u class="pay" style="left:0"></u><u class="pay" style="left:100%"></u>${tl.list.map(x => `<u style="left:${pc(x.at)};background:${eventColor(s, x)}"></u>`).join('')}<u class="now" style="left:${pc(tl.now)}"></u></span>
      <span class="tag">${next ? `<span style="left:${pc(next.at)};transform:translateX(-${pc(next.at)})"><b>${fmt(next.amount)}</b> ${esc(next.name)}, ${soonDay(next.date)}</span>` : ''}</span></button>`;
  }
  function before() {
    const s = S.state(), tl = M.timeline(s, today());
    show('Before payday', `<p class="soft">${tl.list.length ? `${fmt(tl.list.reduce((a, x) => a + x.amount, 0))} to pay before ${longDay(tl.next)}. Safe to spend already leaves this out.` : `Nothing to pay before ${longDay(tl.next)}.`}</p><div class="gap">${tl.list.map(x => line(`<u class="dot" style="background:${eventColor(s, x)}"></u>${esc(x.name)}`, fmt(x.amount), `data-do="${x.kind === 'card' ? 'account' : 'cat-now'}" data-id="${esc(x.id)}"`, soonDay(x.date).replace(/^t/, 'T'))).join('')}</div>`, 'half');
  }
  function home() {
    const s = S.state(), t = today(), safe = M.safeToSpend(s, t), ppl = M.people(s, t), days = M.daysBetween(t, safe.until), net = ppl.owesMe - ppl.iOwe, recent = s.transactions.filter(x => x.date).sort(byDate).slice(0, desk.matches ? 6 : 3), tl = M.timeline(s, t), r = M.monthReport(s, M.monthOf(t), t), mon = monthOnly(M.monthOf(t));
    const bad = S.error && ['bad_pass', 'locked', 'not_script', 'no_passcode'].includes(S.error.code), wait = S.error || S.demo;
    const daily = safe.amount > 0 && days > 0 ? `<span class="ink">${S.hide ? '₱•••' : fmt(Math.floor(safe.amount / days / 100) * 100)} a day</span> until payday, ${longDay(safe.until)}.` : `Payday is ${longDay(safe.until)}.`;
    const tile = (kind, name, v, cls) => `<button data-do="seen" data-id="${kind}"><small>${name} in ${mon}</small><b class="${cls}">${S.hide ? '₱•••••' : whole(v)}</b></button>`;
    return `<div class="page">${wait ? `<button class="status ${S.error ? 'red' : ''}" data-do="${bad ? 'reconnect' : 'sync'}">${esc(syncLine())}</button>` : ''}
      ${oldScript() ? '<button class="note" data-do="page" data-id="setup"><b>Update your Google script.</b> Screenshot checks and income types need the new Code.gs.</button>' : ''}
      <p class="hi">${greeting(s, tl, safe)}</p>${hero('Safe to spend', safe.amount, daily)}${timeline(s, tl)}<div class="io">${tile('income', 'Income', r.income, S.hide ? '' : 'green')}${tile('spent', 'Spent', r.spent, '')}</div>${blocks(s, t)}
      <div class="cols"><section>${head('IOUs', `<span class="soft num">${net ? (net > 0 ? '+' : '') + fmt(net) : ''}</span>`)}${ppl.list.slice(0, 5).map(p => line(esc(p.name), owes(p), `data-do="person" data-id="${esc(p.name)}"`)).join('')}<div class="row"><button class="link" data-do="iou-new">Add IOU</button>${ppl.list.length > 5 ? `<button class="link" data-do="page" data-id="ious">See all ${ppl.list.length}</button>` : ''}</div></section>
      <section>${head('Recent', '<button class="link soft" data-do="go" data-id="activity">See all</button>')}${recent.map(x => txRow(s, x, true)).join('') || '<p class="soft empty">Tap plus to log your first transaction.</p>'}</section></div></div>`;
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
      ${breakdown(s, cats)}<div class="cols">${groups(s).map(g => `<section>${head(esc(g.name), `<span class="soft num">${whole(g.items.reduce((a, k) => a + M.at(cats, k.id, month).available, 0))}</span>`)}<div class="bars">${g.items.map(k => catBar(k, M.at(cats, k.id, month))).join('')}</div></section>`).join('')}</div>
      <button class="btn alt" data-do="cat-edit" data-id="">Add category</button></div>`;
  }
  /* What each group takes from this month's budget */
  const GREY = ['#F5F5F1', '#BDBDB7', '#8E8E88', '#686863', '#4C4C49', '#3A3A37'];
  function groupShares(s, cats) {
    const list = groups(s).map(g => ({ name: g.name, items: g.items.map(k => ({ k, v: Math.max(0, M.at(cats, k.id, month).assigned) })).filter(x => x.v).sort((a, b) => b.v - a.v) })).map(g => ({ ...g, v: g.items.reduce((a, x) => a + x.v, 0) })).filter(g => g.v).sort((a, b) => b.v - a.v), pct = M.shares(list.map(g => g.v));
    return list.map((g, i) => ({ ...g, pct: pct[i], color: GREY[Math.min(i, GREY.length - 1)] }));
  }
  function breakdown(s, cats) {
    const list = groupShares(s, cats); if (!list.length) return ''; const say = p => p ? p + '%' : 'Under 1%';
    return `<section class="split">${head(`Where ${whole(list.reduce((a, g) => a + g.v, 0))} goes`)}<div class="whole" aria-hidden="true">${list.map(g => `<button tabindex="-1" data-do="group" data-id="${esc(g.name)}" style="flex-grow:${g.v};background:${g.color}"></button>`).join('')}</div><div class="keys">${list.map(g => `<button data-do="group" data-id="${esc(g.name)}"><u class="dot" style="background:${g.color}"></u><span class="clip">${esc(g.name)}</span><b>${say(g.pct)}</b></button>`).join('')}</div></section>`;
  }
  function groupSheet(name) {
    const s = S.state(), cats = M.categories(s, today(), month), g = groupShares(s, cats).find(x => x.name === name); if (!g) return; const pct = M.shares(g.items.map(x => x.v));
    show(name, `<p class="big">${whole(g.v)}</p><p class="soft">Assigned in ${monthOnly(month)}, ${g.pct}% of your budget.</p><div class="bars gap">${g.items.map((x, i) => { const row = `<span class="clip">${esc(x.k.name)}</span><b>${fmt(x.v)} <span class="pc">${pct[i]}%</span></b>`; return `<button class="bar" data-do="cat" data-id="${esc(x.k.id)}"><span class="in">${row}</span><span class="in lit" aria-hidden="true" style="clip-path:inset(0 ${100 - x.v / g.v * 100}% 0 0)">${row}</span></button>`; }).join('')}</div>`, 'half');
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
    const what = t.type === 'transfer' ? `${acct} to ${nameOf(s.accounts, t.to_account_id)}` : [t.type === 'expense' || t.type === 'friend_paid' || t.type === 'refund' ? cat || 'No category' : t.type === 'income' ? M.incomeType(t) || 'Income' : TYPES[t.type], t.type === 'friend_paid' ? `${link[0] ? link[0].person : 'a friend'} paid` : t.type === 'expense' && link.length ? `split with ${link.map(i => i.person).join(' and ')}` : acct].filter(Boolean).join(', ');
    return line(esc(title), `<span class="${inn ? 'green' : ''}">${inn ? '+' : t.type === 'adjust' ? '−' : ''}${fmt(a)}</span>`, `data-do="edit" data-id="${esc(t.id)}"`, esc(dated ? `${soonDay(t.date) === 'today' ? 'Today' : dt(t.date)}, ${what}` : what));
  }
  const KINDS = { spent: ['expense', 'friend_paid', 'refund'], income: ['income'], back: ['repay_in', 'repay_out'], moves: ['transfer'] };
  const kept = () => {
    const s = S.state(), k = q.trim().toLowerCase();
    return s.transactions.filter(t => t.date && (!kindFilter || KINDS[kindFilter].includes(t.type)) && (!monthFilter || M.monthOf(t.date) === monthFilter) && (!acctFilter || t.account_id === acctFilter || t.to_account_id === acctFilter) &&
      (!k || [t.merchant, t.note, t.reference, t.amount, nameOf(s.categories, t.category_id), ...s.ious.filter(i => i.txn_id === t.id || i.id === t.iou_id).map(i => i.person)].join(' ').toLowerCase().includes(k))).sort(byDate);
  };
  function results() {
    const s = S.state(), all = kept(); let day = '', out = '';
    all.slice(0, shown).forEach(t => { if (t.date !== day) { out += `<h2 class="day">${t.date === today() ? 'Today' : t.date === M.addDays(today(), -1) ? 'Yesterday' : dt(t.date, { weekday: 'long', month: 'long', day: 'numeric' })}</h2>`; day = t.date; } out += txRow(s, t); });
    return (out || `<p class="soft empty">${s.transactions.length ? 'Nothing matches.' : 'Tap plus to log your first transaction.'}</p>`) + (all.length > shown ? '<button class="btn alt" data-do="more">Show more</button>' : '');
  }
  /* The main number follows the filters. With everything showing, it is what you spent. */
  function activityHero(s) {
    const t = today(), cm = M.monthOf(t), when = monthFilter ? ` in ${monthOnly(monthFilter)}` : ' in all', from = acctFilter ? ` from ${esc(nameOf(s.accounts, acctFilter))}` : '', into = acctFilter ? ` into ${esc(nameOf(s.accounts, acctFilter))}` : '';
    const mine = x => (!monthFilter || M.monthOf(x.date) === monthFilter) && x.date <= t, add = (types, inn) => s.transactions.filter(x => x.date && mine(x) && types.includes(x.type) && (!acctFilter || x.account_id === acctFilter || !inn && x.to_account_id === acctFilter)).reduce((a, x) => a + M.c(x.amount), 0);
    const veil = v => S.hide ? '₱•••' : whole(v), income = add(['income'], true), out = M.spending(s, t).filter(x => mine(x) && (!acctFilter || x.acct === acctFilter)).reduce((a, x) => a + x.v, 0);
    const btn = `<button class="find" data-do="find" aria-label="${finding ? 'Close search' : 'Search'}" aria-expanded="${finding}">${svg(finding ? 'x' : 'search')}</button>`;
    if (kindFilter === 'income') return hero(`Income${into}${when}`, income, 'Repayments from friends stay out of this.', btn);
    if (kindFilter === 'back') { const got = add(['repay_in'], true), gave = add(['repay_out'], true); return hero(`Paid back to you${when}`, got, gave ? `You paid back <span class="ink">${veil(gave)}</span>.` : '', btn); }
    if (kindFilter === 'moves') return hero(`Moved${when}`, add(['transfer']), 'Between your own accounts. Not spending.', btn);
    const p = monthFilter && !acctFilter ? M.pace(s, monthFilter, t) : null, gap = p && p.old ? p.spent - p.was : null;
    return hero(`Spent${from}${when}`, out, kindFilter ? (gap === null ? 'Your share only.' : !gap ? `Same as ${monthOnly(p.prev)}.` : `<span class="ink">${veil(Math.abs(gap))} ${gap < 0 ? 'less' : 'more'}</span> than ${p.now ? 'this point in ' : ''}${monthOnly(p.prev)}.`) : `<span class="ink">${veil(income)}</span> came in.`, btn);
  }
  /* Each menu is as wide as the choice it shows */
  const chip = (id, label, list, val, all) => `<select id="${id}" aria-label="${label}" style="width:calc(${((list.find(x => x[0] === val) || [0, all])[1].length * .55 + .3).toFixed(2)}em + 47px)">${options(list, val, all)}</select>`;
  function activity() {
    const s = S.state(), cm = M.monthOf(today()), months = [...new Set([cm, ...(monthFilter ? [monthFilter] : []), ...s.transactions.filter(t => t.date).map(t => M.monthOf(t.date))])].sort().reverse();
    return `<div class="page">${activityHero(s)}${finding ? `<label class="search">${svg('search')}<input id="q" type="search" placeholder="Search" aria-label="Search" autocomplete="off" value="${esc(q)}"></label>` : ''}<div class="chips">${chip('kf', 'Type', [['spent', 'Spent'], ['income', 'Income'], ['back', 'Paid back'], ['moves', 'Transfers']], kindFilter, 'All')}${chip('mf', 'Month', months.map(m => [m, monthOnly(m)]), monthFilter, 'All time')}${chip('af', 'Account', s.accounts.filter(a => live(a) || a.id === acctFilter).map(a => [a.id, a.name]), acctFilter, 'All accounts')}</div><div id="results">${results()}</div></div>`;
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
        return `<div class="bank" data-bank="${esc(a.id)}" style="top:${y[i]}px;background-color:${bg};color:${inkOn(bg)}"><button data-do="lift" data-id="${esc(a.id)}" aria-expanded="${a.id === lift}"><span class="clip">${esc(a.name)}</span><b>${none ? 'Not open' : fmt(now[a.id])}</b></button><div class="row"><span>${say}</span><button class="det" data-do="account" data-id="${esc(a.id)}">Details</button></div></div>`;
      }).join('')}</div>
      ${ms.length > 1 ? `<div class="months" role="group" aria-label="Month">${ms.map((m, i) => `<button data-do="pick" data-id="${m}" aria-pressed="${m === pick}" aria-label="${mName(m)}"><i style="height:${Math.max(3, Math.abs(tot[i]) / max * 116)}px${tot[i] < 0 ? ';background:var(--red)' : ''}"></i>${dt(m + '-01', { month: 'short' })}</button>`).join('')}</div>` : ''}
      <button class="btn alt" data-do="acct-edit" data-id="">Add account</button></div>`;
  }
  /* Slide the cards in place so the move animates */
  function liftCard(id) {
    lift = lift === id ? '' : id; const list = S.state().accounts.filter(live), y = place(list, lift), box = main.querySelector('.stack'); if (!box) return;
    box.style.height = stackH(list.length, lift) + 'px'; box.querySelectorAll('.bank').forEach((e, i) => { e.style.top = y[i] + 'px'; e.firstChild.setAttribute('aria-expanded', e.dataset.bank === lift); });
  }
  /* Check balances. Screenshots fill the numbers in; typing works too. The app compares, names what it can and asks about the rest. */
  function reconcile() {
    Sh = { rc: true, val: {}, shots: {}, lost: [], on: {}, pick: {}, name: {}, busy: '', err: '' };
    show('Check balances', '<form data-form="reconcile"><div id="rc"></div><p class="err" id="err" role="alert"></p><div class="foot"><button class="btn">Save checks</button></div></form>', 'full'); paintCheck();
  }
  function checkNow() {
    const s = S.state(), acc = {}; Sh.bad = '';
    s.accounts.filter(live).forEach(a => { const raw = String(Sh.val[a.id] || '').trim(); if (!raw) return; const v = num(raw); if (isNaN(v)) { Sh.bad = a.name; return; } acc[a.id] = { ...M.joinScreens(Sh.shots[a.id] || []), bank: M.c(a.type === 'card' ? -v : v) }; });
    Sh.acc = acc; return Sh.r = M.checkAll(s, today(), acc, Sh);
  }
  const upload = (id, text) => `<label class="shot">${svg('shot')}<span>${text}</span><input type="file" accept="image/*" multiple data-shots="${esc(id)}"></label>`;
  function paintCheck() {
    const s = S.state(), b = M.balances(s, today()), r = checkNow(), top = $('#rc'); if (!top) return;
    top.innerHTML = `<p class="soft">Add a balance screenshot from each bank, or type what it shows. Skip any account you like.</p>${Sh.busy ? `<p class="note" role="status">${esc(Sh.busy)}</p>` : upload('', 'Add screenshots')}${Sh.err ? `<p class="err">${esc(Sh.err)}</p>` : ''}
      ${Sh.lost.map((x, i) => `<div class="set"><div class="row say"><b class="clip">${esc(x.bank_name || 'Unknown bank')}</b><span class="soft">${lostSum(x)}</span></div>${field('Which account?', `<select data-lost="${i}">${acctOpts(s, '', NONE)}</select>`)}${x.bank_name && lostSum(x) ? `<div class="f"><button type="button" class="link grow" data-do="rc-new" data-id="${i}">Add ${esc(x.bank_name)} to Pocket</button><button type="button" class="link soft" data-do="rc-drop" data-id="${i}">Skip</button></div>` : ''}</div>`).join('')}
      ${s.accounts.filter(live).map(a => { const card = a.type === 'card', n = (Sh.shots[a.id] || []).length; return `<div class="set" data-acct="${esc(a.id)}"><div class="row say"><b class="clip">${esc(a.name)}</b><span class="soft">Pocket has ${card ? fmt(-b[a.id]) + ' owed' : fmt(b[a.id])}</span></div>${field(card ? 'You owe' : 'Bank shows', `<input name="${esc(a.id)}" data-rec="${esc(a.id)}" inputmode="decimal" placeholder="0" autocomplete="off" value="${tidy(Sh.val[a.id])}">`)}<div class="res">${result(s, a, r)}</div></div>${n ? `<button type="button" class="link soft tiny" data-do="rc-undo" data-id="${esc(a.id)}">Remove ${n === 1 ? 'this screenshot' : 'these screenshots'}</button>` : ''}`; }).join('')}`;
  }
  const lostSum = x => { const o = M.readScreen(x, x.credit_limit > 0, today()), v = M.joinScreens([o]).bank; return v === null ? '' : fmt(Math.abs(v)) + (x.credit_limit > 0 ? ' owed' : ''); };
  /* One menu names a line: a category, a kind of income, a transfer or a repayment */
  function pickOpts(s, id, v, val, rest) {
    const grp = (t, l) => l.length ? `<optgroup label="${t}">${options(l, val)}</optgroup>` : '', own = s.accounts.filter(a => live(a) && a.id !== id).map(a => ['t:' + a.id, `${v < 0 ? 'To' : 'From'} ${a.name}`]), cats = s.categories.filter(live).map(k => ['c:' + k.id, k.name]);
    const owed = M.ious(s, today()).filter(i => i.left >= Math.abs(v) && (i.direction === 'i_owe') === (v < 0)).map(i => ['b:' + i.id, v < 0 ? `You paid back ${i.person}` : `${i.person} paid you back`]);
    return (rest ? options([['look', 'I will look for it'], ['fix', 'Fix the balance']], val) : options([], val, NONE)) + (v < 0 ? grp('Spending', cats) : grp('Income', [['i:Interest', 'Interest'], ['i:Cashback', 'Cashback'], ...M.incomeTypes(s.settings).filter(x => x !== 'Interest').map(x => ['i:' + x, x])])) + grp('Between your accounts', own) + grp('Friends', owed) + (v < 0 ? '' : grp('Refund to', cats));
  }
  function result(s, a, r) {
    const o = r.accounts[a.id]; if (!o) return (Sh.shots[a.id] || []).length ? '<p class="say soft">I have its transactions. Now add or type its balance.</p>' : ''; const sign = v => `<b class="num ${v > 0 ? 'green' : ''}">${v > 0 ? '+' : '−'}${fmt(Math.abs(v))}</b>`; let out = '';
    if (o.fewer) out += `<p class="say red">You had ${o.fewer} accounts here last time. Add a screenshot of the rest.</p>`;
    if (!o.gap) return out + '<p class="say green"><b>Matches</b></p>';
    o.items.filter(x => !x.rest).forEach(x => {
      const t = r.tx(x), half = x.merge && s.transactions.find(q => q.id === x.merge), k = esc(x.key), late = x.date > today();
      const label = x.auto ? (x.pick === 'i:Interest' ? 'Interest' : 'Cashback') : x.text || 'Unnamed', small = [dt(x.date), late ? 'bank date' : '', x.note, half ? `the other half of ${half.merchant || 'your entry'} on ${dt(half.date)}` : ''].filter(Boolean).join(', ');
      out += `<div class="find1"><label class="tick"><input type="checkbox" data-on="${k}"${x.on ? ' checked' : ''}><span class="grow"><b class="clip">${esc(label)}</b><small>${esc(small)}</small></span>${sign(x.v)}</label>${x.auto || half || !x.on ? '' : `${field('What is it?', `<select data-pick="${k}">${pickOpts(s, a.id, x.v, x.pick)}</select>`, x.pick ? '' : 'check')}${/^c:/.test(x.pick) ? field('Shop', `<input data-nm="${k}" autocomplete="off" placeholder="Optional" value="${esc(x.name)}">`) : ''}`}</div>`;
    });
    o.from.forEach(f => { out += `<div class="row say"><span class="soft">Transfer ${f.v > 0 ? 'from' : 'to'} ${esc(nameOf(s.accounts, f.id))}</span>${sign(f.v)}</div>`; });
    const x = o.items.find(q => q.rest);
    if (x && (x.pick !== 'look' || o.left)) {
      const k = esc(x.key), g = x.v, open = x.pick === 'look';
      out += `<p class="say"><b class="${open ? 'red' : ''}">${fmt(Math.abs(g))} ${a.type === 'card' ? (g < 0 ? 'more owed' : 'less owed') : g < 0 ? 'less' : 'more'} than Pocket${o.since ? ` since ${dt(o.since)}` : ''}.</b>${o.first ? ' This check becomes the starting point for interest and cashback.' : ''}</p>${o.short ? `<p class="say soft">Your list stops at ${dt(o.short)}. Add screenshots back to ${dt(o.ok || a.opening_date)}.</p>` : ''}
        ${field('What is it?', `<select name="fix:${esc(a.id)}" data-pick="${k}">${pickOpts(s, a.id, g, x.pick, true)}</select>`)}${/^c:/.test(x.pick) ? field('Shop', `<input data-nm="${k}" autocomplete="off" placeholder="Optional" value="${esc(x.name)}">`) : ''}${open && !Sh.busy ? upload(a.id, o.lines ? 'Add more of its list' : 'Find it in its transaction list') : ''}`;
    } else out += '<p class="say green"><b>Matches once you save</b></p>';
    return out;
  }
  function recLine(el) { Sh.val[el.dataset.rec] = el.value; const r = checkNow(), s = S.state(); sheet.querySelectorAll('[data-acct]').forEach(e => { e.querySelector('.res').innerHTML = result(s, s.accounts.find(a => a.id === e.dataset.acct), r); }); }
  function useScreen(id, raw) {
    const a = S.state().accounts.find(x => x.id === id), card = a.type === 'card', o = M.readScreen(raw, card, today()); (Sh.shots[id] = Sh.shots[id] || []).push(o);
    const v = M.joinScreens(Sh.shots[id]).bank; if (v !== null) Sh.val[id] = String((card ? -v : v) / 100);
  }
  /* One screenshot at a time. A bad one does not stop the rest, and a busy Gemini gets a pause. */
  async function readScreens(files, id) {
    const me = Sh, list = [...files], bad = []; if (oldScript()) { Sh.err = 'Update your Google script first. Setup shows the steps.'; return paintCheck(); } me.err = '';
    for (let i = 0; i < list.length; i++) {
      me.busy = list.length > 1 ? `Reading ${i + 1} of ${list.length}` : 'Reading the screenshot'; if (Sh !== me) return; paintCheck();
      try {
        const img = await shrink(list[i]); let raw;
        for (let go = 0; ; go++) try { raw = await S.check(img, 'image/jpeg', today(), id); break; } catch (e) { if (e.code !== 'gemini_limit' || go > 1 || Sh !== me) throw e; me.busy = `Gemini needs a short break. Trying ${i + 1} of ${list.length} again soon`; paintCheck(); await new Promise(f => setTimeout(f, S.pause || 25000)); }
        if (Sh !== me) return; // you closed the sheet
        const to = id || (S.state().accounts.some(a => a.id === raw.account_id && live(a)) ? raw.account_id : ''); if (to) useScreen(to, raw); else me.lost.push(raw);
        const own = to && M.readScreen(raw, S.state().accounts.find(a => a.id === to).type === 'card', today()); if (own && own.bank === null && !own.parts.length && own.lifetime === null && !Object.keys(own.months).length && !own.lines.length) bad.push([i, 'shows no balance or transactions I can use']);
      } catch (e) { bad.push([i, e.message]); if (e.code === 'gemini_key' || e.code === 'no_gemini_key' || e.code === 'network') break; }
    }
    if (Sh !== me) return; me.busy = ''; me.err = bad.map(([i, t]) => (list.length > 1 ? `Screenshot ${i + 1}: ` : '') + t).join(' '); paintCheck();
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
    const inRow = Object.entries(r.types).sort((a, z) => z[1] - a[1]), inTop = Math.max(1, ...inRow.map(x => x[1])), banks = Object.entries(r.interest).sort((a, z) => z[1] - a[1]);
    const came = inRow.length ? `<section>${head('Where it came from')}<div class="bars">${inRow.map(([k, v]) => { const row = `<span class="clip">${esc(k || 'No type')}</span><b>${fmt(v)} <span class="pc">${Math.round(v / Math.max(1, r.income) * 100)}%</span></b>`; return `<div class="bar"><span class="in">${row}</span><span class="in lit" aria-hidden="true" style="clip-path:inset(0 ${100 - v / inTop * 100}% 0 0)">${row}</span></div>`; }).join('')}</div></section>${banks.length ? `<section>${head('Interest by bank')}${banks.map(([id, v]) => line(esc(nameOf(s.accounts, id)), fmt(v))).join('')}<p class="soft tiny">After tax.</p></section>` : ''}` : '';
    const moves = mv && mv.length ? `<section>${head('Biggest moves')}<p class="soft">Against your usual${p.now ? ' by this day' : ''}</p>${mv.slice(0, 4).map(x => line(esc(nameOf(s.categories, x.id) || 'No category'), `<span class="${x.diff > 0 ? 'red' : 'green'}">${x.diff > 0 ? '+' : ''}${whole(x.diff)}</span>`, `data-do="spent" data-id="${esc(x.id)}"`)).join('')}</section>` : '';
    const rows = Object.entries(r.by).sort((a, z) => z[1] - a[1]), max = Math.max(1, ...rows.map(x => x[1]));
    const went = rows.length ? `<section>${head('Where it went')}<div class="bars">${rows.map(([id, v]) => { const row = `<span class="clip">${esc(nameOf(s.categories, id) || 'No category')}</span><b>${fmt(v)}</b>`; return `<button class="bar" data-do="spent" data-id="${esc(id)}"><span class="in">${row}</span><span class="in lit" aria-hidden="true" style="clip-path:inset(0 ${100 - Math.max(0, v / max * 100)}% 0 0)">${row}</span></button>`; }).join('')}</div></section>` : '';
    return `<div class="page">${monthHead(cm)}<h1 class="title">${h}</h1>${p.old && p.spent ? `<p class="soft"><span class="ink">${whole(p.spent)}${p.now ? ' so far' : ''}.</span> ${p.now ? `By this day in ${prev} you had spent` : `In ${prev} you spent`} ${whole(p.was)}.</p>` : p.old ? '' : '<p class="soft">Comparisons start after your first full month.</p>'}${graph}${burn}${kept}${came}${moves}${went}<p class="soft tiny gap">Shared bills count your share only. Transfers and repayments stay out.${r.fixes ? ` Balance fixes: ${fmt(r.fixes)}.` : ''}</p></div>`;
  }
  const catTx = (s, id, m) => s.transactions.filter(x => x.date && M.monthOf(x.date) === m && (x.category_id || '') === id && ['expense', 'refund', 'friend_paid', 'repay_in'].includes(x.type)).sort(byDate);
  function spent(id) { const s = S.state(), r = M.monthReport(s, month, today()); show(nameOf(s.categories, id) || 'No category', `<p class="big">${fmt(r.by[id] || 0)}</p><p class="soft">Spent in ${mName(month)}</p><div class="gap">${catTx(s, id, month).map(x => txRow(s, x, true)).join('')}</div>`, 'half'); }


  /* ---------- Setup ---------- */
  const ownTypes = s => M.incomeTypes(s.settings).filter(x => !['Salary', 'Interest', 'Misc'].includes(x));
  function setup() {
    const s = S.state(), u = (S.cfg || {}).url || '', info = (a, b) => `<div class="f"><span>${a}</span><b class="clip">${b}</b></div>`;
    return `<div class="page"><h1 class="title">Setup</h1>${oldScript() ? '<p class="note"><b>Update your Google script.</b> Paste the new Code.gs over the old one, save, then choose Deploy, Manage deployments, the pencil, New version, Deploy.</p>' : ''}
      <section>${head('Google Sheet')}<div class="set">${info('Status', S.demo ? 'Sample data' : S.error ? '<span class="red">Problem</span>' : 'Connected')}${S.demo ? '' : info(S.queue.length ? `${S.queue.length} waiting to send` : 'Last update', S.at ? new Date(S.at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : 'Never')}${u ? info('App address', esc(u.replace(/^https:\/\/script\.google\.com\/macros\/s\//, '').replace(/^(.{5}).*(.{8})$/, '$1…$2'))) : ''}${S.info.version ? info('Script version', esc(S.info.version)) : ''}</div>${S.error ? `<p class="err">${esc(S.error.message)}</p>` : ''}<div class="row two"><button class="btn alt" data-do="reconnect">${S.demo ? 'Connect your sheet' : 'Change address'}</button>${S.demo ? '' : '<button class="btn" data-do="sync">Update now</button>'}</div></section>
      <section>${head('Gemini key', `<span class="soft">${S.info.gemini ? 'Saved' : 'Not set'}</span>`)}<form data-form="key"><div class="set">${field('New key', '<input name="key" type="password" autocomplete="off" placeholder="Paste here">')}</div><p class="soft tiny">Get a free key at aistudio.google.com/apikey. It goes to your Google script. This device doesn't keep it.</p><p class="err" role="alert"></p><button class="btn alt">Test and save key</button></form></section>
      <section>${head('Your name')}<form data-form="name"><div class="set">${field('Name', `<input name="name" autocomplete="given-name" placeholder="For the greeting" maxlength="24" value="${esc(s.settings.name || '')}">`)}</div><button class="btn alt">Save name</button></form></section>
      <section>${head('Income types')}<form data-form="types"><div class="set">${ownTypes(s).map((x, i) => field(`Type ${i + 1}`, `<input name="t${i}" data-was="${esc(x)}" autocomplete="off" maxlength="24" value="${esc(x)}">`)).join('')}${field('New type', '<input name="new" autocomplete="off" maxlength="24" placeholder="Optional">')}</div><p class="soft tiny">Salary, Interest and Misc stay. Pocket needs them. Renaming a type renames its entries, and clearing one moves them to Misc.</p><button class="btn alt">Save types</button></form></section>
      <section>${head('Paydays')}<form data-form="pay"><div class="set">${field('Days', `<input name="days" autocomplete="off" value="${esc(s.settings.pay_days || '12,27')}">`)}</div><p class="err" role="alert"></p><p class="soft tiny">Your logged salary sets the real date. Until then, a weekend payday counts as Monday.</p><button class="btn alt">Save paydays</button></form></section>
      <section><button class="btn ${S.demo ? 'alt' : 'del'}" data-do="off">${S.demo ? 'Leave sample data' : 'Disconnect this device'}</button></section></div>`;
  }
  function welcome() {
    return `<div class="welcome"><h1>Pocket</h1><p class="soft">Connect your Google Sheet. The setup guide gives you the address and passcode.</p><form data-form="connect"><div class="set">${field('App address', `<input name="url" type="url" autocomplete="off" autocapitalize="off" placeholder="Ends in /exec" value="${esc((S.cfg || {}).url)}" required>`)}${field('Passcode', '<input name="pass" type="password" autocomplete="current-password" required>')}${field('Gemini key', '<input name="key" type="password" autocomplete="off" placeholder="Optional">')}</div><p class="err" id="err" role="alert"></p><button class="btn">Connect</button></form><button class="btn alt" data-do="demo">Try sample data</button>${S.cfg && S.data ? '<button class="btn alt" data-do="back">Go back</button>' : ''}</div>`;
  }

  /* ---------- Frame ---------- */
  const PAGES = { home, budget, activity, accounts, goals, reports, ious: iousPage, setup };
  const NAV = [['home', 'Home', 'home'], ['budget', 'Budget', 'lines'], ['log', 'Log', 'plus'], ['activity', 'Activity', 'activity'], ['more', 'More', 'more']];
  const SIDE = [['accounts', 'Accounts'], ['goals', 'Goals'], ['ious', 'IOUs'], ['reports', 'Reports'], ['setup', 'Setup']];
  function render() {
    const ready = S.data && (S.cfg || S.demo) && !render.connect; nav.hidden = !ready; nav.className = 'glass' + (nav.classList.contains('min') ? ' min' : '');
    if (!ready) { document.body.classList.remove('in'); if (!main.querySelector('[data-form=connect]')) main.innerHTML = welcome(); return; }
    const f = document.activeElement, typing = f && main.contains(f) && f.matches('input, select');
    if (typing && f.id === 'q') $('#results').innerHTML = results(); else if (!(typing && tab === 'setup')) main.innerHTML = PAGES[tab]();
    const on = Math.max(0, NAV.findIndex(n => n[0] === tab)), i = NAV.some(n => n[0] === tab) ? on : 4;
    if (!nav.firstChild) nav.innerHTML = '<i class="lens"></i>' + NAV.map(([id, n, k]) => id === 'log' ? `<button class="log" data-do="log" aria-label="Log a transaction"><i>${svg(k)}</i><span class="lab">Log</span></button>` : `<button data-do="${id === 'more' ? 'menu' : 'go'}" data-id="${id}">${svg(k)}<span class="lab">${n}</span></button>`).join('') + SIDE.map(([id, n]) => `<button class="side" data-do="go" data-id="${id}">${n}</button>`).join('');
    nav.style.setProperty('--i', i); document.body.classList.toggle('in', ready); nav.querySelectorAll('button').forEach((b, k) => k === i || b.dataset.id === tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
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
  const move = v => { y = v; sheet.style.transform = desk.matches ? (v > 0 ? 'translateX(100%)' : 'none') : `translateY(${v}px)`; };
  function snap(v) { stop = v; sheet.classList.remove('drag'); sheet.classList.toggle('half', v > 0); const g = sheet.querySelector('.grab'); if (g) g.setAttribute('aria-label', v > 0 ? 'Show more' : 'Close'); move(v); }
  function show(title, html, size) {
    const fresh = sheet.hidden || sheet.classList.contains('gone'), was = sheet.querySelector('.body'), top = was && !fresh && sheet.dataset.t === title ? was.scrollTop : 0;
    clearTimeout(timer); if (fresh) back = document.activeElement;
    sheet.dataset.t = title; sheet.setAttribute('aria-label', title); sheet.hidden = scrim.hidden = false; sheet.classList.remove('gone'); document.body.classList.add('open'); main.inert = nav.inert = !desk.matches;
    sheet.innerHTML = `<button class="grab" data-do="grab"></button><div class="row head"><h1 class="clip">${esc(title)}</h1><button class="ghost" data-do="close" aria-label="Close">${svg('x')}</button></div><div class="body">${html}</div>`;
    H = roomy.matches ? innerHeight : sheet.offsetHeight; if (roomy.matches) size = ''; const half = Math.round(H - innerHeight * .6), to = size === 'half' && half > 60 ? half : 0; sheet.dataset.half = to || '';
    if (fresh) { sheet.classList.add('drag'); move(H); sheet.offsetHeight; scrim.classList.add('on'); sheet.focus({ preventScroll: true }); snap(to); } else { snap(size === 'half' && stop > 0 ? to : 0); sheet.querySelector('.body').scrollTop = top; }
  }
  function close() {
    field0 = null; pad.hidden = true;
    F = Sh = null; document.body.classList.remove('open'); main.inert = nav.inert = false; sheet.classList.remove('drag'); sheet.classList.add('gone'); scrim.classList.remove('on'); move(H || innerHeight); if (back && back.isConnected) back.focus({ preventScroll: true });
    clearTimeout(timer); timer = setTimeout(() => { sheet.hidden = scrim.hidden = true; sheet.innerHTML = ''; }, 330); render();
  }
  let drag = null;
  const begin = (e, yy) => { if (desk.matches || sheet.classList.contains('gone')) return; drag = { y0: yy, from: y, on: false, last: yy, t: e.timeStamp, v: 0, body: e.target.closest('.body') }; };
  function during(e, yy) {
    if (!drag) return; const d = yy - drag.y0, b = drag.body;
    if (!drag.on) { if (Math.abs(d) < 6) return; if (b && stop === 0 && (b.scrollTop > 0 || d < 0)) { drag = null; return; } drag.on = true; drag.y0 = yy; sheet.classList.add('drag'); }
    if (e.cancelable) e.preventDefault(); const dt2 = Math.max(1, e.timeStamp - drag.t); drag.v = .6 * (yy - drag.last) / dt2 + .4 * drag.v; drag.last = yy; drag.t = e.timeStamp;
    const v = drag.from + yy - drag.y0; move(v < 0 ? v / 6 : v);
  }
  function finish() { if (!drag) return; const g = drag; drag = null; if (!g.on) return; swallow = true; setTimeout(() => { swallow = false; }, 60); const to = y + g.v * 180, stops = [0, ...(sheet.dataset.half ? [+sheet.dataset.half] : []), H], best = stops.reduce((a, b) => Math.abs(b - to) < Math.abs(a - to) ? b : a); best === H ? close() : snap(best); }
  let swallow = false;
  for (const m of [roomy, desk]) m.addEventListener('change', () => { if (!sheet.hidden && !sheet.classList.contains('gone')) { main.inert = nav.inert = !desk.matches; H = roomy.matches ? innerHeight : sheet.offsetHeight; snap(0); } render(); }); // turning a tablet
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
      F = { ...t, edit: true, link, person: link[0] ? link[0].person : '', splits: t.type === 'expense' ? link.map(i => ({ id: i.id, person: i.person, amount: i.amount })) : [], mine: '', unsure: [] };
    } else F = { id: uid('tx'), type: 'expense', date: today(), amount: '', account_id: '', to_account_id: '', category_id: '', merchant: '', note: '', reference: '', iou_id: '', source: 'manual', splits: [], mine: '', person: '', unsure: [], link: [], income_type: '' };
    if (F.type === 'income' && !F.income_type) F.income_type = M.incomeType(F);
    logForm();
  }
  /* Everyone on the bill. A share left alone fills itself in: whatever is left, spread evenly. */
  const cents = v => String(v).trim() === '' ? null : M.c(num(v));
  const splitNow = () => M.shareOut(M.c(num(F.amount) || 0), [cents(F.mine), ...F.splits.map(x => cents(x.amount))]);
  const ghost = v => (v / 100).toLocaleString('en-PH', { minimumFractionDigits: v % 100 ? 2 : 0, maximumFractionDigits: 2 });
  function splitSay(x) {
    if (!num(F.amount)) return 'Enter the full bill above.';
    if (x.left < 0) return `<span class="red">The shares are ${plain(-x.left)} more than the bill.</span>`;
    if (!x.ok) return `<span class="red">${plain(x.left)} of the bill has no one yet. Clear a share to let it fill in.</span>`;
    return `<b>${F.type === 'friend_paid' ? `You owe ${esc(F.person.trim() || 'them')} ${plain(x.shares[0])}.` : `You get back ${plain(x.shares.slice(1).reduce((a, v) => a + v, 0))}.`}</b> <span class="soft">Type a share to set it. The rest adjust.</span>`;
  }
  function splitBox() {
    const x = splitNow(), box = (i, v) => `<input data-split="${i}" data-k="amount" inputmode="decimal" placeholder="${ghost(x.shares[i + 1])}" aria-label="Share" autocomplete="off" value="${tidy(v)}">`;
    return `<div class="set">${F.splits.length ? `<div class="f share"><b class="who">You</b>${box(-1, F.mine)}<i class="rm"></i></div>` : ''}${F.splits.map((p, i) => `<div class="f share">${p.payer ? `<b class="who clip" id="payer">${esc(F.person.trim() || 'Who paid')}</b>` : `<input class="left who" data-split="${i}" data-k="person" list="names" placeholder="Name" aria-label="Name" autocomplete="off" value="${esc(p.person)}">`}${box(i, p.amount)}${p.payer ? '<i class="rm"></i>' : `<button type="button" class="rm" data-do="split-del" data-id="${i}" aria-label="Remove">${svg('x')}</button>`}</div>`).join('')}
        <div class="f"><button type="button" class="link grow" data-do="split-add">${svg('adduser')} ${F.splits.length ? 'Add another' : F.type === 'friend_paid' ? 'Split this bill' : 'Split with a friend'}</button>${F.splits.length ? '<button type="button" class="link" data-do="split-even">Split evenly</button>' : ''}</div></div>${F.splits.length ? `<p id="mine">${splitSay(x)}</p>` : F.type === 'friend_paid' ? '<p class="soft tiny" id="mine">You owe the full amount. If the bill was shared, enter the full bill and split it.</p>' : ''}`;
  }
  function paintSplit() { const m = $('#mine'); if (!m || !F.splits.length) return; const x = splitNow(); sheet.querySelectorAll('[data-k=amount]').forEach(e => { e.placeholder = ghost(x.shares[+e.dataset.split + 1]); }); m.innerHTML = splitSay(x); const p = $('#payer'); if (p) p.textContent = F.person.trim() || 'Who paid'; }
  const FIXED = ['repay_in', 'repay_out', 'borrow', 'adjust'];
  const wide = v => Math.max(1.2, String(v).length * .5 + .4) + 'em';
  function logForm(msg) {
    const s = S.state(), T = F.type, fixed = FIXED.includes(T), locked = fixed || F.edit && F.link.length > 0, u = k => F.unsure.includes(k) ? 'check' : '', friend = T === 'friend_paid';
    const names = [...new Set(s.ious.map(i => i.person))], open = sheet.querySelector('details') ? sheet.querySelector('details').open : !!(F.reference || F.note) && F.edit;
    const kind = friend ? 'expense' : T, who = { transfer: 'From', income: 'Into', refund: 'Back into', repay_in: 'Into', borrow: 'Into' }[T] || 'Paid with';
    show(F.edit ? 'Edit' : 'Log', `<form data-form="log">${locked ? `<p class="soft">${TYPES[T]}</p>` : `<div class="seg" role="group" aria-label="Type">${['expense', 'income', 'transfer', 'refund'].map(k => `<button type="button" data-do="type" data-id="${k}" aria-pressed="${k === kind}">${TYPES[k]}</button>`).join('')}</div>`}
      <label class="amount ${u('amount')}"><span>₱</span><input data-f="amount" aria-label="Amount" inputmode="decimal" placeholder="0" autocomplete="off" style="width:${wide(M.group(F.amount))}" value="${tidy(F.amount)}"></label>
      ${F.edit ? '' : `<label class="shot">${svg('shot')}<span id="scan">Fill from a screenshot</span><input id="file" type="file" accept="image/*" ></label>`}
      ${msg ? `<p class="note">${esc(msg)}</p>` : ''}
      <div class="set">${field(who, `<select data-f="account_id">${acctOpts(s, friend ? FRIEND : F.account_id, friend ? undefined : NONE, T === 'expense' && !locked || friend ? [[FRIEND, 'A friend paid']] : [])}</select>`, u('account_id'))}
      ${friend ? field('Who paid', `<input data-f="person" list="names" placeholder="Name" autocomplete="off" value="${esc(F.person)}">`) : ''}${T === 'transfer' ? field('To', `<select data-f="to_account_id">${acctOpts(s, F.to_account_id, NONE)}</select>`, u('to_account_id')) : ''}
      ${['expense', 'refund', 'friend_paid'].includes(T) ? field('Category', `<select data-f="category_id">${catOpts(s, F.category_id, NONE)}</select>`, u('category_id')) : ''}
      ${T === 'income' ? field('Type', `<select data-f="income_type">${options([...new Set([...M.incomeTypes(s.settings), F.income_type])].filter(Boolean).map(x => [x, x]), F.income_type, NONE)}</select>`, u('income_type')) : ''}
      ${fixed ? '' : field(T === 'transfer' ? 'Label' : T === 'income' ? 'From' : 'Merchant', `<input data-f="merchant" placeholder="Optional" autocomplete="off" value="${esc(F.merchant)}">`, u('merchant'))}${field('Date', `<input data-f="date" type="date" max="${today()}" value="${esc(F.date)}">`, u('date'))}</div>
      ${T === 'expense' || friend && !F.edit ? splitBox() : ''}
      ${fixed ? '' : `<details${open || u('reference') ? ' open' : ''}><summary>Reference and note</summary><div class="set">${field('Reference', `<input data-f="reference" autocomplete="off" value="${esc(F.reference)}">`, u('reference'))}${field('Note', `<input data-f="note" autocomplete="off" value="${esc(F.note)}">`)}</div></details>`}
      <datalist id="names">${names.map(n => `<option value="${esc(n)}">`).join('')}</datalist><div id="match">${matchBox(s)}</div><p class="err" id="err" role="alert"></p>
      ${F.edit ? '<button type="button" class="btn del" data-do="tx-del">Delete</button>' : ''}<div class="foot"><button class="btn" id="save">${saveLabel(s)}</button></div></form>`, 'full');
  }
  const draft = () => ({ ...F, amount: num(F.amount) || 0 });
  const matches = s => FIXED.includes(F.type) || F.type === 'friend_paid' || !num(F.amount) ? { dupes: [], pairs: [] } : M.findMatches(s, draft());
  const saveLabel = s => F.edit ? 'Save changes' : matches(s).dupes.length ? 'Save anyway' : 'Save';
  /* Older than a balance you already checked: it goes in the history and the balance stays */
  function pastNote(s) {
    const hit = [F.type === 'friend_paid' ? '' : F.account_id, F.type === 'transfer' ? F.to_account_id : ''].filter(Boolean).map(id => [nameOf(s.accounts, id), M.settledBy(s, id, F.date)]).filter(x => x[1]);
    return hit.length && F.type !== 'adjust' ? `<p class="soft tiny" id="past">${hit.map(([n, d]) => `${esc(n)}'s balance on ${dt(d)} already includes this, so it stays the same.`).join(' ')}</p>` : '';
  }
  function matchBox(s) { return matchNote(s) + pastNote(s); }
  function matchNote(s) {
    const m = matches(s), say = t => `${esc(t.merchant || TYPES[t.type])}, ${fmt(M.c(t.amount))}, ${dt(t.date)}`;
    if (m.dupes.length && !F.edit) return `<p class="note"><b>You may have logged this already.</b><br>${say(m.dupes[0])}</p>`;
    if (m.pairs.length && !F.edit) return `<div class="note"><b>This looks like the other half of a transfer.</b><br>${say(m.pairs[0])}<button type="button" class="btn" style="margin-top:10px" data-do="merge" data-id="${esc(m.pairs[0].id)}">Turn both into one transfer</button></div>`;
    return '';
  }
  function txRowOut(o) { const r = {}; ['id', 'date', 'type', 'amount', 'account_id', 'to_account_id', 'category_id', 'merchant', 'note', 'reference', 'iou_id', 'source', 'income_type'].forEach(k => { r[k] = o[k] === undefined ? '' : o[k]; }); return r; }
  function dateOk(date) {
    if (!/^\d{4}-\d\d-\d\d$/.test(date)) return fail('Pick a date.');
    if (date > today()) return fail('That date is in the future. Log it once it happens.');
    return true;
  }
  function saveLog() {
    const s = S.state(), t = F.type, amount = num(F.amount);
    if (!amount || amount < 0 && t !== 'adjust') return fail('Enter an amount above zero.');
    if (t !== 'friend_paid' && !F.account_id) return fail('Pick an account.');
    if (t === 'transfer' && (!F.to_account_id || F.to_account_id === F.account_id)) return fail('Pick two different accounts.');
    if (['expense', 'refund', 'friend_paid'].includes(t) && !F.category_id) return fail('Pick a category.');
    if (t === 'income' && !F.income_type) return fail('Pick a type of income.');
    if (!dateOk(F.date)) return;
    const row = txRowOut({ ...F, amount }), ops = [], st = M.ious(s, today());
    if (t === 'friend_paid' && F.splits.length) { // only your share is your spending
      const x = splitNow(); if (!x.ok) return fail(x.left < 0 ? 'The shares add up to more than the bill.' : 'The shares add up to less than the bill.');
      if (!(x.shares[0] > 0)) return fail('Your share is zero, so you owe nothing here.');
      row.amount = x.shares[0] / 100; if (!row.note) row.note = `Your share of ${plain(M.c(amount))}`;
    }
    if (t === 'friend_paid') row.account_id = '';
    if (t !== 'transfer') row.to_account_id = ''; if (t !== 'income') row.income_type = '';
    if (['income', 'transfer', 'borrow', 'adjust'].includes(t)) row.category_id = '';
    ops.push(put('transactions', row));
    if (t === 'expense') {
      const x = splitNow(), sp = F.splits.map((p, i) => ({ ...p, amount: x.shares[i + 1] / 100 }));
      if (sp.length && !x.ok) return fail(x.left < 0 ? 'The shares add up to more than the bill.' : 'The shares add up to less than the bill.');
      if (sp.some(p => !String(p.person).trim())) return fail('Give each person a name.');
      if (sp.some(p => !(p.amount > 0))) return fail('Everyone you add needs a share above zero. Remove anyone who owes nothing.');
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
      if (old && M.c(row.amount) < ((st.find(i => i.id === old.id) || {}).paid || 0)) return fail('You already repaid more than that.');
      if (t === 'friend_paid' || old) ops.push(put('ious', { ...(old || { id: uid('iou'), forgiven: false, note: F.merchant }), date: F.date, person: F.person.trim(), direction: 'i_owe', amount: row.amount, category_id: row.category_id, txn_id: F.id }));
    }
    if (F.iou_id) { const i = st.find(x => x.id === F.iou_id), was = M.c((s.transactions.find(x => x.id === F.id) || {}).amount); if (i && M.c(amount) - was > i.total - i.paid) return fail('That is more than what is still owed.'); }
    const edit = F.edit, cat = ['expense', 'friend_paid'].includes(t) && M.monthOf(F.date) === M.monthOf(today()) ? F.category_id : '';
    S.commit(ops); close(); toast(edit ? 'Changes saved' : 'Saved');
    if (cat) { const n = S.state(), cm = M.monthOf(today()); if (M.at(M.categories(n, today(), cm), cat, cm).available < 0) { month = cm; render(); catSheet(cat, true); } }
  }
  async function shrink(file) {
    const url = URL.createObjectURL(file), img = new Image(); img.src = url;
    try { await img.decode(); } catch (e) { throw new Error('This phone could not open that image. Take a screenshot of it and try again.'); }
    const k = Math.min(1, 1800 / Math.max(img.width, img.height)), cv = document.createElement('canvas');
    cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k); cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url);
    return cv.toDataURL('image/jpeg', .88).split(',')[1];
  }
  async function readShot(file) {
    const label = $('#scan'), id = F.id; label.textContent = 'Reading the screenshot';
    try {
      const d = await S.scan(await shrink(file), 'image/jpeg', today());
      if (!F || F.id !== id) return; // you closed the form
      const s = S.state(), has = (l, v) => l.some(r => r.id === v && live(r)) ? v : '', un = new Set(d.unsure || []);
      F.type = ['expense', 'income', 'refund', 'transfer'].includes(d.type) ? d.type : 'expense';
      F.amount = d.amount > 0 ? d.amount : ''; F.date = /^\d{4}-\d\d-\d\d$/.test(d.date) && d.date <= today() ? d.date : (un.add('date'), today());
      F.account_id = has(s.accounts, d.account_id); F.to_account_id = has(s.accounts, d.to_account_id); F.category_id = has(s.categories, d.category_id);
      F.income_type = M.incomeTypes(s.settings).includes(d.income_type) ? d.income_type : M.guessType(d.merchant || ''); F.merchant = d.merchant || ''; F.reference = d.reference || ''; F.source = 'screenshot';
      const need = ['amount', 'account_id', ...(F.type === 'transfer' ? ['to_account_id'] : F.type === 'income' ? ['income_type'] : ['category_id'])];
      need.forEach(x => { if (!F[x]) un.add(x); });
      ['to_account_id', 'category_id', 'income_type', 'note', 'type'].forEach(x => { if (!need.includes(x)) un.delete(x); });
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
  function assignSheet() { const s = S.state(), id = Sh.id, n = M.at(M.categories(s, today(), month), id, month), v = n.assigned / 100; show('Assign to ' + nameOf(s.categories, id), `<form data-form="assign"><label class="amount"><span>₱</span><input name="amount" data-w aria-label="Assigned this month" inputmode="decimal" autocomplete="off" style="width:${wide(M.group(v))}" value="${tidy(v)}"></label><p class="soft">Total for ${mName(month)}. ${fmt(M.toAssign(s, today()))} left to assign.</p><button class="btn">Save amount</button></form>`); Sh = { id }; }
  function moveSheet() { const s = S.state(), id = Sh.id, cats = M.categories(s, today(), month); show('Move from ' + nameOf(s.categories, id), `<form data-form="move"><label class="amount"><span>₱</span><input name="amount" data-w aria-label="Amount" inputmode="decimal" placeholder="0" autocomplete="off"></label><p class="soft">${fmt(M.at(cats, id, month).available)} available</p><div class="set">${field('To', `<select name="to">${spare(s, cats, id, false, '')}</select>`)}</div><p class="err" id="merr" role="alert"></p><button class="btn">Move money</button></form>`); Sh = { id }; }
  const moveRow = (from, to, amount, source) => put('budget', { id: uid('bud'), month, from_category_id: from, to_category_id: to, amount, source });
  function catEdit(id, D) {
    const s = S.state(), old = s.categories.find(x => x.id === id), k = { kind: 'spend', group: '', ...old, ...D }; Sh = { id };
    const save = k.kind === 'save', type = save ? (k.goal_type === 'balance' ? (k.goal_mode || (k.goal_date ? 'date' : 'pace')) : k.goal_mode || (k.goal_type || num(k.target) ? 'add' : 'date')) : k.goal_type === 'add' ? 'add' : 'refill';
    const amount = (label, name, v, ph) => field(label, `<input name="${name}" inputmode="decimal" autocomplete="off" placeholder="${ph || 'None'}" value="${tidy(v || '')}">`);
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
    const pay = (dir, total) => `<h2>${dir === 'in' ? 'They paid you back' : 'You paid them back'}</h2><form data-form="settle" data-dir="${dir}"><div class="set">${field('Amount', `<input name="amount" inputmode="decimal" autocomplete="off" value="${tidy(total / 100)}">`)}${field(dir === 'in' ? 'Into' : 'Paid with', `<select name="account">${acctOpts(s, '', NONE)}</select>`)}${field('Date', `<input name="date" type="date" max="${today()}" value="${today()}">`)}</div><p class="err" role="alert"></p><button class="btn">Record repayment</button></form>`;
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
    show(id ? 'Edit account' : 'Add account', `<form data-form="acct"><div class="set">${field('Name', `<input name="name" autocomplete="off" placeholder="Maya" value="${esc(a.name)}">`)}${field('Type', `<select name="type" id="atype">${options([['bank', 'Bank'], ['ewallet', 'E-wallet'], ['cash', 'Cash'], ['card', 'Credit card'], ['investment', 'Investment']], type)}</select>`)}${field('Card color', `<input name="color" type="color" value="${id ? paint(a, s.accounts.filter(live).indexOf(a)) : '#8FA3B8'}">`)}</div><div class="set">${field(card ? 'What you owed' : 'Opening balance', `<input name="opening" inputmode="decimal" autocomplete="off" value="${tidy(a.opening_balance ? (card ? -a.opening_balance : a.opening_balance) : '')}" placeholder="0">`)}${field('As of', `<input name="date" type="date" max="${today()}" value="${esc(a.opening_date)}">`)}</div>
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
    reconcile() {
      if (Sh.busy) return fail('Wait for the screenshots to finish.'); if (Sh.lost.length) return fail('Pick an account for each screenshot at the top, or skip it.');
      const r = checkNow(), s = S.state(), ids = Object.keys(Sh.acc), ops = [], fixed = {}; if (Sh.bad) return fail(`Enter a number for ${Sh.bad}.`); if (!ids.length) return fail('Add a screenshot or type at least one balance.');
      for (const o of r.items) {
        if (!o.on || o.rest && (o.pick === 'look' || !o.v)) continue;
        if (o.merge) { const t = s.transactions.find(q => q.id === o.merge), out = t.type === 'expense'; ops.push(put('transactions', { ...t, type: 'transfer', account_id: out ? t.account_id : o.id, to_account_id: out ? o.id : t.account_id, category_id: '', income_type: '' })); continue; }
        const t = r.tx(o); if (!t) return fail(`Say what ${o.text || 'each line'} is in ${nameOf(s.accounts, o.id)}, or untick it.`);
        if (t.type === 'adjust') fixed[o.id] = true; ops.push(put('transactions', txRowOut({ ...t, id: uid('tx'), source: 'check' })));
      }
      const next = { ...s, transactions: [...s.transactions.filter(t => !ops.some(o => o.row.id === t.id)), ...ops.map(o => o.row)] }, bal = M.balances(next, today()); let look = 0;
      ids.forEach(id => { const x = Sh.acc[id], gap = x.bank - bal[id]; if (gap) look++; ops.push(put('checks', { id: uid('chk'), date: today(), account_id: id, bank_balance: x.bank / 100, app_balance: bal[id] / 100, gap: gap / 100, details: M.checkDetails(next, id, x, r.accounts[id], !gap) })); });
      const n = ids.length; S.commit(ops); close(); toast(look ? `${n} checked, ${look} to look for` : n === 1 ? 'Balance checked' : `${n} balances checked`);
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
      if (!(amount > 0)) return fail('Enter an amount above zero.'); if (!who) return fail('Enter a name.'); if (!dateOk(date)) return;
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
    types(f) {
      const s = S.state(), ops = [], list = []; f.querySelectorAll('input').forEach(e => { const v = e.value.replace(/[,:]/g, ' ').trim(), was = e.dataset.was; if (v && !list.includes(v)) list.push(v); if (was && v !== was) s.transactions.filter(t => t.income_type === was).forEach(t => ops.push(put('transactions', { ...t, income_type: v || 'Misc' }))); });
      S.commit([put('settings', { key: 'income_types', value: list.join(',') || 'None' }), ...ops]); document.activeElement.blur(); render(); toast('Income types saved');
    },
    name(f) { S.commit([put('settings', { key: 'name', value: new FormData(f).get('name').trim() })]); document.activeElement.blur(); render(); toast('Name saved'); },
    pay(f) {
      const d = new FormData(f), days = d.get('days').split(/[,\s]+/).filter(Boolean).map(Number); if (!days.length || days.some(n => !Number.isInteger(n) || n < 1 || n > 31)) { f.querySelector('.err').textContent = 'Enter days from 1 to 31, such as 12, 27.'; return; };
      S.commit([put('settings', { key: 'pay_days', value: days.join(',') })]); document.activeElement.blur(); render(); toast('Paydays saved');
    }
  };
  const newSlug = (name, list) => { const b = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'item'; let id = b, n = 2; while (list.some(r => r.id === id)) id = b + '-' + n++; return id; };

  /* ---------- Taps ---------- */
  function twice(b, text) { if (b.dataset.sure) return true; b.dataset.sure = 1; b.textContent = text; return false; }

  const act = {
    go(id) { const same = tab === id; tab = id; month = M.monthOf(today()); shown = 60; if (id !== 'activity') { q = acctFilter = kindFilter = ''; monthFilter = month; finding = false; } if (document.activeElement) document.activeElement.blur(); render(); scrollTo({ top: 0, behavior: same ? 'smooth' : 'instant' }); nav.classList.remove('min'); },
    page(id) { if (!sheet.hidden) close(); pick = lift = ''; act.go(id); }, menu, why, reconcile, over: id => { month = M.monthOf(today()); catSheet(id, true); }, spent, pick(m) { pick = m; render(); },
    'log-pay'() { startLog(); F.type = 'income'; F.income_type = 'Salary'; F.merchant = 'Payroll'; logForm(); },
    'rc-drop'(i) { Sh.lost.splice(+i, 1); paintCheck(); }, 'rc-undo'(id) { delete Sh.shots[id]; delete Sh.val[id]; paintCheck(); },
    'rc-new'(i) {
      const s = S.state(), x = Sh.lost.splice(+i, 1)[0], card = x.credit_limit > 0, id = newSlug(x.bank_name, s.accounts), v = M.joinScreens([M.readScreen(x, card, today())]).bank;
      S.commit([put('accounts', { id, name: x.bank_name, type: card ? 'card' : /gcash|maya|grab|shopee/i.test(x.bank_name) ? 'ewallet' : 'bank', opening_balance: v / 100, opening_date: today(), cutoff_day: card ? 15 : '', due_day: card ? 31 : '', active: true, sort: Math.max(0, ...s.accounts.map(k => +k.sort || 0)) + 1 })]);
      useScreen(id, x); paintCheck(); toast(`${x.bank_name} added`);
    },
    before, group: groupSheet, 'cat-now'(id) { month = M.monthOf(today()); catSheet(id); }, seen(kind) { act.go('activity'); kindFilter = kind; render(); },
    find() { finding = !finding; q = ''; monthFilter = finding ? '' : M.monthOf(today()); shown = 60; render(); const e = $('#q'); if (e) e.focus(); },
    grab() { if (swallow) return; stop > 0 ? snap(0) : close(); },
    month(n) { month = M.addMonths(month, +n); render(); }, hide() { S.hide = !S.hide; render(); }, lift: liftCard, 'goal-new': () => catEdit('', { kind: 'save' }), more() { shown += 100; render(); },
    sync() { if (S.demo) toast('Connect your sheet to save for real'); else S.sync(); }, reconnect() { render.connect = true; main.innerHTML = ''; render(); scrollTo(0, 0); }, back() { render.connect = false; render(); },
    demo() { S.startDemo(today()); render.connect = false; tab = 'home'; render(); scrollTo(0, 0); }, close, log: () => startLog(),
    edit(id) { startLog(S.state().transactions.find(t => t.id === id)); }, assign: assignSheet, move: moveSheet,
    type(id) { if (id !== 'expense') { F.splits = []; F.mine = ''; } F.type = id; logForm(); }, 'split-add'() { if (F.type === 'friend_paid' && !F.splits.length) F.splits.push({ person: '', amount: '', payer: true }); else F.splits.push({ person: '', amount: '' }); logForm(); const e = sheet.querySelectorAll('[data-k=person]'); if (e.length) e[e.length - 1].focus(); },
    'split-del'(i) { F.splits.splice(+i, 1); if (!F.splits.length) F.mine = ''; logForm(); },
    'split-even'() { F.mine = ''; F.splits.forEach(x => { x.amount = ''; }); logForm(); },
    merge(id) { const s = S.state(), t = s.transactions.find(x => x.id === id), out = t.type === 'expense'; if (!dateOk(F.date)) return; S.commit([put('transactions', { ...t, type: 'transfer', account_id: out ? t.account_id : F.account_id, to_account_id: out ? F.account_id : t.account_id, category_id: '', income_type: '', date: t.date < F.date ? t.date : F.date, reference: t.reference || F.reference })]); close(); toast('Saved as one transfer'); },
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
    account, 'acct-edit': id => acctEdit(id), 'acct-log'(id) { close(); act.go('activity'); acctFilter = id; monthFilter = ''; render(); },
    'acct-off'(_, b) { const s = S.state(), a = s.accounts.find(x => x.id === Sh.id); if (M.balances(s, today())[a.id]) return fail('Bring this balance to zero first, or its money drops out of view.'); if (!twice(b, 'Tap again to remove')) return; S.commit([put('accounts', { ...a, active: false })]); close(); toast('Account removed'); },
    off(_, b) { if (!S.demo && !twice(b, S.queue.length ? 'Tap again. Unsent changes will be lost' : 'Tap again to disconnect')) return; S.disconnect(); close(); main.innerHTML = ''; render(); scrollTo(0, 0); }
  };
  document.addEventListener('click', e => { const b = e.target.closest('[data-do]'); if (!b || !act[b.dataset.do]) return; if (swallow) return;
    if (desk.matches && !sheet.hidden && !sheet.contains(b)) { // the page stays usable beside the panel
      if (F && F.dirty && b.dataset.do !== 'hide') { toast('Save or close this entry first'); return; }
      if (['go', 'page', 'month', 'pick', 'seen'].includes(b.dataset.do)) close();
    }
    act[b.dataset.do](b.dataset.id, b);
  });
  document.addEventListener('submit', e => { e.preventDefault(); forms[e.target.dataset.form](e.target); });
  /* ---------- Amount fields: separators as you type, and a row of math keys ---------- */
  const isAmt = t => t && t.matches && t.matches('input[inputmode=decimal]');
  function commas(t, how) {
    let at = t.selectionStart === null ? t.value.length : t.selectionStart, n = M.group(t.value.slice(0, at)).replace(/,/g, '').length, raw = M.group(t.value).replace(/,/g, '');
    if (raw === t._raw && how === 'deleteContentBackward' && n) { raw = raw.slice(0, n - 1) + raw.slice(n); n--; } // only a comma went, so take the digit too
    t._raw = raw; const v = M.group(raw); if (v === t.value) return; t.value = v;
    for (at = 0; n > 0 && at < v.length; at++) if (v[at] !== ',') n--;
    if (document.activeElement === t) t.setSelectionRange(at, at);
  }
  const pad = document.createElement('div'); pad.id = 'pad'; pad.hidden = true; let field0 = null;
  pad.innerHTML = [['+', 'Add'], ['−', 'Subtract'], ['×', 'Multiply'], ['÷', 'Divide']].map(k => `<button type="button" data-key="${k[0]}" aria-label="${k[1]}">${k[0]}</button>`).join('') + '<button type="button" data-key="=" aria-live="polite"></button>';
  document.body.append(pad);
  function padSum() { if (!field0) return; const b = pad.lastChild, on = M.isMath(field0.value), v = num(field0.value); b.textContent = !on ? '' : isNaN(v) ? 'Check the math' : '= ' + plain(M.c(v)).replace(/^-/, '−'); b.disabled = !on || isNaN(v); }
  function padPlace() { // above the phone keyboard, or right under the field when there is none
    if (!field0 || pad.hidden) return; const vv = visualViewport, end = vv ? vv.offsetTop + vv.height : innerHeight, keys = vv && document.documentElement.clientHeight - vv.height > 120, f = field0.getBoundingClientRect(), h = pad.offsetHeight;
    pad.classList.toggle('float', !keys); const box = sheet.getBoundingClientRect(); pad.style.left = box.left + box.width / 2 + 'px'; pad.style.width = box.width - (keys ? 0 : 40) + 'px'; pad.style.top = (keys ? end - h : f.bottom + 6 + h > end ? f.top - h - 6 : f.bottom + 6) + 'px';
    const b = field0.closest('.body'); if (!b) return; if (!keys) { if (b.dataset.lift) { b.style.paddingBottom = b.dataset.lift = ''; } return; }
    const under = () => Math.ceil(field0.getBoundingClientRect().bottom - (end - h - 8)); let u = under(); if (u <= 0) return;
    b.scrollTop += u; if ((u = under()) > 0) { b.dataset.lift = 1; b.style.paddingBottom = parseFloat(getComputedStyle(b).paddingBottom) + u + 'px'; if ((u = under()) > 0) b.scrollTop += u; }
  }
  const padShow = () => { if (field0) { pad.hidden = false; padSum(); padPlace(); } };
  function total(t) { if (!t.isConnected || sheet.classList.contains('gone') || !M.isMath(t.value)) return; const v = num(t.value); if (isNaN(v)) return; t.value = M.group(v); t._raw = ''; t.dispatchEvent(new Event('input', { bubbles: true })); }
  document.addEventListener('focusin', e => { if (!isAmt(e.target)) return; field0 = e.target; field0._raw = M.group(field0.value).replace(/,/g, ''); setTimeout(padShow, matchMedia('(pointer: coarse)').matches ? 320 : 0); });
  document.addEventListener('focusout', e => { if (!isAmt(e.target)) return; const t = e.target; field0 = null; pad.hidden = true; setTimeout(() => total(t)); });
  for (const n of ['pointerdown', 'mousedown', 'touchstart']) pad.addEventListener(n, e => { e.stopPropagation(); if (n !== 'touchstart') e.preventDefault(); }, { passive: n === 'touchstart' }); // keep the keyboard up
  pad.addEventListener('click', e => {
    const b = e.target.closest('[data-key]'), t = field0; if (!b || !t) return; const k = b.dataset.key; if (k === '=') { total(t); t.setSelectionRange(t.value.length, t.value.length); return; }
    let a = t.selectionStart, z = t.selectionEnd; if (a === z && /[+−×÷]/.test(t.value[a - 1] || '')) a--; // a second sign replaces the first
    if (!t.value.slice(0, a) && k !== '−') return;
    t.setRangeText(k, a, z, 'end'); t.dispatchEvent(new Event('input', { bubbles: true }));
  });
  if (window.visualViewport) { visualViewport.addEventListener('resize', padPlace); visualViewport.addEventListener('scroll', padPlace); }
  document.addEventListener('scroll', padPlace, true);

  document.addEventListener('input', e => {
    const t = e.target;
    if (isAmt(t)) { commas(t, e.inputType); padSum(); }
    if (t.id === 'q') { q = t.value; shown = 60; $('#results').innerHTML = results(); }
    if (t.id === 'kf' || t.id === 'mf' || t.id === 'af') { if (t.id === 'kf') kindFilter = t.value; else if (t.id === 'mf') monthFilter = t.value; else acctFilter = t.value; shown = 60; render(); $('#' + t.id).focus({ preventScroll: true }); return; }
    if (t.dataset.rec) recLine(t); if (t.dataset.nm) Sh.name[t.dataset.nm] = t.value;
    if (t.dataset.on) { Sh.on[t.dataset.on] = t.checked; paintCheck(); return; } if (t.dataset.pick) { Sh.pick[t.dataset.pick] = t.value; paintCheck(); return; }
    if (t.dataset.lost) { const x = Sh.lost.splice(+t.dataset.lost, 1)[0]; useScreen(t.value, x); paintCheck(); return; }
    if (t.dataset.w !== undefined || t.dataset.f === 'amount') t.style.width = wide(t.value);
    if (!F) return; if (sheet.contains(t)) F.dirty = true;
    if (t.dataset.f === 'account_id' && (t.value === FRIEND) !== (F.type === 'friend_paid')) {
      const friend = t.value === FRIEND, first = F.splits[0]; F.type = friend ? 'friend_paid' : 'expense'; F.account_id = friend ? '' : t.value;
      if (first) { if (friend) { F.person = F.person || first.person; first.payer = true; } else { first.person = F.person; first.payer = false; } } // keep the split you already typed
      logForm(); return;
    }
    if (t.dataset.f) { F[t.dataset.f] = t.value === FRIEND ? '' : t.value; F.unsure = F.unsure.filter(x => x !== t.dataset.f); t.closest('label').classList.remove('check'); if (t.dataset.f === 'merchant' && F.type === 'income' && !F.income_type) { const g = M.guessType(t.value); if (g) { F.income_type = g; sheet.querySelector('[data-f=income_type]').value = g; } } }
    if (t.dataset.split) { if (t.dataset.split === '-1') F.mine = t.value; else F.splits[+t.dataset.split][t.dataset.k] = t.value; }
    paintSplit();
    if (t.dataset.f) { const s = S.state(); $('#match').innerHTML = matchBox(s); $('#save').textContent = saveLabel(s); }
  });
  document.addEventListener('change', e => { if (e.target.id === 'file' && e.target.files[0]) readShot(e.target.files[0]); if (e.target.dataset.shots !== undefined && e.target.files.length) readScreens(e.target.files, e.target.dataset.shots); if (e.target.dataset.cat !== undefined) { const d = Object.fromEntries(new FormData(e.target.form)); d.goal_repeat = d.goal_repeat === '1'; if (e.target.name === 'kind') { delete d.goal_mode; } catEdit(Sh.id, d); } if (e.target.id === 'atype') { const n = sheet.querySelector('[name=name]').value; acctEdit(Sh.id, e.target.value); sheet.querySelector('[name=name]').value = n; } });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !sheet.hidden) close();
    if (e.key.toLowerCase() === 'n' && !e.metaKey && !e.ctrlKey && !e.altKey && !nav.hidden && !F && !e.target.closest('input, select, textarea')) { e.preventDefault(); startLog(); } });
  /* Drop or paste a screenshot anywhere */
  const shotIn = d => d && [...d.files].find(f => f.type.startsWith('image/'));
  function takeShot(f, all) { if (Sh && Sh.rc && !sheet.hidden) { if (!Sh.busy) readScreens(all, ''); return; } if (nav.hidden || !f) return; if (F && (F.edit || F.dirty)) return toast('Save or close this entry first'); if (!F) startLog(); readShot(f); }
  document.addEventListener('dragover', e => { if ([...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
  document.addEventListener('drop', e => { if (!e.dataTransfer.files.length) return; e.preventDefault(); takeShot(shotIn(e.dataTransfer), [...e.dataTransfer.files].filter(f => f.type.startsWith('image/'))); });
  document.addEventListener('paste', e => { const f = shotIn(e.clipboardData); if (f) { e.preventDefault(); takeShot(f, [f]); } });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - (S.at || 0) > 60000) S.sync(); });
  addEventListener('online', () => S.sync());

  S.onChange = render;
  render(); S.sync();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
