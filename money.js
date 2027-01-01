/* Money math. No screens and no network in this file. All results are in centavos. */
(function (root) {
  'use strict';
  const c = v => Math.round((Number(v) || 0) * 100);
  const pad = n => String(n).padStart(2, '0');
  const iso = d => d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  const utc = s => new Date(s + 'T00:00:00Z');
  const addDays = (s, n) => { const d = utc(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
  const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);
  const monthOf = s => String(s).slice(0, 7);
  const addMonths = (m, n) => { const [y, k] = m.split('-').map(Number); return iso(new Date(Date.UTC(y, k - 1 + n, 1))).slice(0, 7); };
  const lastDay = m => { const [y, k] = m.split('-').map(Number); return new Date(Date.UTC(y, k, 0)).getUTCDate(); };
  const dayIn = (m, day) => m + '-' + pad(Math.min(Number(day), lastDay(m)));

  const until = (state, day) => state.transactions.filter(t => t.date && t.date <= day);

  /* How one transaction moves each account */
  function effects(t) {
    const a = c(t.amount);
    switch (t.type) {
      case 'expense': case 'repay_out': return [[t.account_id, -a]];
      case 'income': case 'refund': case 'repay_in': case 'borrow': case 'adjust': return [[t.account_id, a]];
      case 'transfer': return [[t.account_id, -a], [t.to_account_id, a]];
      default: return []; // friend_paid touches no account of yours
    }
  }
  function onCategory(t) {
    const a = c(t.amount);
    if (t.type === 'expense' || t.type === 'friend_paid') return -a;
    if (t.type === 'refund' || t.type === 'repay_in') return a;
    return 0;
  }

  function balances(state, day) {
    const out = {};
    state.accounts.forEach(a => { out[a.id] = !a.opening_date || a.opening_date <= day ? c(a.opening_balance) : 0; });
    until(state, day).forEach(t => effects(t).forEach(([id, d]) => { if (id in out) out[id] += d; }));
    return out;
  }

  function ious(state, day) {
    const paid = {};
    until(state, day).forEach(t => { if (t.iou_id && (t.type === 'repay_in' || t.type === 'repay_out')) paid[t.iou_id] = (paid[t.iou_id] || 0) + c(t.amount); });
    return state.ious.filter(i => !i.date || i.date <= day).map(i => {
      const p = paid[i.id] || 0, left = Math.max(0, c(i.amount) - p);
      return { ...i, total: c(i.amount), paid: p, left: i.forgiven ? 0 : left };
    });
  }
  function people(state, day) {
    const map = {};
    ious(state, day).filter(i => i.left > 0).forEach(i => {
      const k = String(i.person).trim().toLowerCase();
      const p = map[k] || (map[k] = { name: String(i.person).trim(), owesMe: 0, iOwe: 0, items: [] });
      if (i.direction === 'i_owe') p.iOwe += i.left; else p.owesMe += i.left;
      p.items.push(i);
    });
    const list = Object.values(map).sort((a, b) => Math.max(b.owesMe, b.iOwe) - Math.max(a.owesMe, a.iOwe));
    return { list, owesMe: list.reduce((s, p) => s + p.owesMe, 0), iOwe: list.reduce((s, p) => s + p.iOwe, 0) };
  }

  /* Cash, minus card debt, minus what you owe people. Investments stay out of the budget. */
  function pot(state, day) {
    const b = balances(state, day);
    let cash = 0, card = 0;
    state.accounts.forEach(a => { if (a.type === 'card') card += b[a.id]; else if (a.type !== 'investment') cash += b[a.id]; });
    const iOwe = people(state, day).iOwe;
    return { cash, cardDebt: -card, iOwe, net: cash + card - iOwe };
  }

  function categories(state, today, month) {
    const cm = monthOf(today), end = month > cm ? month : cm;
    const act = {}, asg = {};
    let first = cm;
    const add = (o, id, m, v) => { (o[id] = o[id] || {})[m] = (o[id][m] || 0) + v; if (m < first) first = m; };
    until(state, today).forEach(t => { const v = onCategory(t); if (v && t.category_id) add(act, t.category_id, monthOf(t.date), v); });
    state.budget.forEach(b => {
      if (!b.month) return;
      if (b.to_category_id) add(asg, b.to_category_id, b.month, c(b.amount));
      if (b.from_category_id) add(asg, b.from_category_id, b.month, -c(b.amount));
    });
    const out = {};
    state.categories.forEach(k => {
      const months = {}; let carry = 0;
      for (let m = first; m <= end; m = addMonths(m, 1)) {
        const assigned = (asg[k.id] || {})[m] || 0, activity = (act[k.id] || {})[m] || 0;
        const available = carry + assigned + activity;
        months[m] = { carry, assigned, activity, available };
        carry = Math.max(0, available); // an uncovered gap resets and comes out of money left to assign
      }
      const future = Object.entries(asg[k.id] || {}).reduce((s, [m, v]) => s + (m > cm ? v : 0), 0);
      out[k.id] = { months, future, assignedIn: m => (asg[k.id] || {})[m] || 0 };
    });
    return out;
  }
  const EMPTY = { carry: 0, assigned: 0, activity: 0, available: 0 };
  const at = (cats, id, m) => (cats[id] && cats[id].months[m]) || EMPTY;

  function toAssign(state, today) {
    const cm = monthOf(today), cats = categories(state, today, cm);
    let held = 0;
    state.categories.forEach(k => { held += at(cats, k.id, cm).available + cats[k.id].future; });
    return pot(state, today).net - held;
  }

  /* Paydays */
/* Money comes in as one of these. Older entries without a type get one from their label. */
  const FIXED_TYPES = ['Salary', 'Interest', 'Misc'];
  function incomeTypes(settings) { const own = String(settings.income_types === undefined ? 'Sideline,Gift' : settings.income_types).split(',').map(x => x.trim()).filter(x => x && x !== 'None' && !FIXED_TYPES.includes(x)); return ['Salary', 'Interest', ...own, 'Misc']; }
  const guessType = t => /payroll|salary|sweldo|13th month|bonus/i.test(t) ? 'Salary' : /interest/i.test(t) ? 'Interest' : /cash ?back|reward/i.test(t) ? 'Misc' : '';
  const incomeType = t => t.income_type || guessType(t.merchant || '');

  /* A payday is the day your salary lands. Until then it is an estimate, and a weekend moves it to Monday. */
  const payDate = day => { const w = utc(day).getUTCDay(); return addDays(day, w === 6 ? 2 : w === 0 ? 1 : 0); };
  function paydays(state, today, from, to) {
    const days = String(state.settings.pay_days || '12,27').split(',').map(Number).filter(n => n >= 1 && n <= 31), out = [];
    const pay = state.transactions.filter(t => t.type === 'income' && t.date && t.date <= today && (incomeType(t) || 'Salary') === 'Salary').map(t => t.date).sort();
    for (let m = from; m <= to; m = addMonths(m, 1)) days.forEach(d => { const on = dayIn(m, d), got = pay.find(x => x >= addDays(on, -3) && x <= addDays(on, 6)); out.push({ date: got || payDate(on), got: !!got }); });
    return out.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
  }
  function payWindow(state, today) {
    const cm = monthOf(today), all = paydays(state, today, addMonths(cm, -1), addMonths(cm, 2)), last = all.filter(d => d.date <= today).pop(), open = state.accounts.map(a => a.opening_date).filter(Boolean).sort()[0] || today;
    return { last: last.date, next: all.find(d => d.date > today).date, pending: !last.got && last.date < today && open < last.date };
  }

  /* Card bill. The cutoff day itself still belongs to the closing bill. */
  function cardBill(state, card, today) {
    const cut = Number(card.cutoff_day) || 31, due = Number(card.due_day) || 31;
    let m = monthOf(today);
    if (dayIn(m, cut) >= today) m = addMonths(m, -1);
    const closed = dayIn(m, cut), nextClose = dayIn(addMonths(m, 1), cut);
    const dueFor = k => dayIn(due > cut ? k : addMonths(k, 1), due);
    const debt = -balances(state, today)[card.id];
    const billed = -balances(state, closed)[card.id];
    let credits = 0;
    until(state, today).forEach(t => { if (t.date > closed) effects(t).forEach(([id, d]) => { if (id === card.id && d > 0) credits += d; }); });
    const billLeft = Math.max(0, billed - credits);
    return { closed, due: dueFor(m), billLeft, nextClose, nextDue: dueFor(addMonths(m, 1)), open: debt - billLeft, debt };
  }

  function safeToSpend(state, today) {
    const cm = monthOf(today), p = pot(state, today), cats = categories(state, today, cm), next = payWindow(state, today).next;
    let bills = 0, savings = 0, later = 0;
    state.categories.forEach(k => {
      const now = at(cats, k.id, cm), avail = Math.max(0, now.available), target = k.active === false ? 0 : c(k.target);
      later += cats[k.id].future;
      if (k.kind === 'save') savings += avail;
      if (k.kind !== 'bill') return;
      const due = Number(k.due_day);
      let hold = avail;
      if (due && target) {
        const spent = -now.activity;
        const needNow = dayIn(cm, due) < next ? Math.max(0, target - spent) : 0;
        hold = Math.max(avail, needNow);
        const nm = addMonths(cm, 1);
        if (dayIn(nm, due) < next) hold += Math.max(0, target - cats[k.id].assignedIn(nm) - Math.max(0, avail - needNow));
      }
      bills += hold;
    });
    return { amount: p.net - bills - savings - later, cash: p.cash, cardDebt: p.cardDebt, iOwe: p.iOwe, bills, savings, later, until: next };
  }

  /* What a category asks for in one month.
     refill: top up to the target. add: set aside the target every month. balance: build toward a total. */
  function goal(k, n, month) {
    const target = c(k.target), type = k.goal_type || (k.kind === 'save' ? 'add' : 'refill');
    const g = { type, target, monthly: target, need: 0, date: '', pct: 0, done: false };
    if (!target) return g;
    if (type === 'refill') g.need = Math.max(0, target - n.carry - n.assigned);
    else if (type === 'add') g.need = Math.max(0, target - n.assigned);
    else {
      let date = /^\d{4}-\d\d$/.test(k.goal_date) ? k.goal_date : '';
      if (date && k.goal_repeat) while (date < month) date = addMonths(date, 12);
      const short = Math.max(0, target - n.carry);
      let left = 1; while (date && addMonths(month, left) <= date) left++;
      g.date = date; g.monthly = date ? Math.ceil(short / left / 100) * 100 : Math.min(short, c(k.goal_monthly));
      g.need = Math.max(0, g.monthly - n.assigned); g.done = n.available >= target;
      g.pct = Math.max(0, Math.min(100, Math.floor(n.available / target * 100)));
    }
    return g;
  }

  /* Overspending and bills due before next payday first, then other due dates, daily spending, savings. */
  function autoAssign(state, today, month) {
    let left = toAssign(state, today);
    const cats = categories(state, today, month), next = payWindow(state, today).next, plan = [];
    state.categories.filter(k => k.active !== false).map(k => {
      const n = at(cats, k.id, month), g = goal(k, n, month), due = k.kind === 'save' ? (g.date || '9999') : Number(k.due_day) ? dayIn(month, k.due_day) : '';
      const need = Math.max(g.need, -n.available, 0);
      const rank = n.available < 0 ? 0 : k.kind === 'save' ? 4 : due && due < next ? 1 : due ? 2 : 3;
      return { id: k.id, need, rank, due, sort: Number(k.sort) || 0 };
    }).filter(x => x.need > 0)
      .sort((a, b) => a.rank - b.rank || (a.due < b.due ? -1 : a.due > b.due ? 1 : 0) || a.sort - b.sort)
      .forEach(x => { const give = Math.min(x.need, Math.max(0, left)); if (give > 0) plan.push({ id: x.id, amount: give, short: x.need - give }); left -= give; });
    return { plan, left };
  }

  /* Same reference number, or same amount, account and date within a day */
  function findMatches(state, d) {
    const ref = s => String(s || '').replace(/[^a-z0-9]/gi, '').toLowerCase();
    const flow = t => effects(t).filter(e => e[0]);
    const dupes = [], pairs = [];
    state.transactions.forEach(t => {
      if (t.id === d.id || !t.date || !d.date) return;
      const a = ref(t.reference), b = ref(d.reference), apart = Math.abs(daysBetween(t.date, d.date)), near = apart <= 5 && c(t.amount) === c(d.amount);
      if (a && b && a === b) { dupes.push(t); return; }
      if (!near) return;
      const same = flow(t).some(([id, v]) => flow(d).some(([i2, v2]) => id === i2 && Math.sign(v) === Math.sign(v2)));
      if (same && !(a && b) && apart <= 1) { dupes.push(t); return; }
      const out = x => x.type === 'expense', inn = x => x.type === 'income' || x.type === 'refund';
      if ((out(t) && inn(d) || inn(t) && out(d)) && t.account_id && d.account_id && t.account_id !== d.account_id && !state.ious.some(i => i.txn_id === t.id)) pairs.push(t);
    });
    return { dupes, pairs };
  }

  /* Every peso you spent, by day. Spending counts your share only. Repayments from friends are never income. */
  function spending(state, today) {
    const shared = {};
    ious(state, today).forEach(i => { if (i.txn_id && i.direction !== 'i_owe') shared[i.txn_id] = (shared[i.txn_id] || 0) + (i.forgiven ? Math.min(i.paid, i.total) : i.total); });
    return until(state, today).map(t => ({ date: t.date, acct: t.account_id || '', cat: t.category_id || '', v: t.type === 'expense' ? c(t.amount) - (shared[t.id] || 0) : t.type === 'friend_paid' ? c(t.amount) : t.type === 'refund' ? -c(t.amount) : 0 })).filter(x => x.v);
  }
  function monthReport(state, month, today) {
    const by = {}, types = {}, interest = {}; let income = 0, fixes = 0;
    until(state, today).filter(t => monthOf(t.date) === month).forEach(t => { if (t.type === 'income') { const v = c(t.amount), k = incomeType(t); income += v; types[k] = (types[k] || 0) + v; if (k === 'Interest') interest[t.account_id] = (interest[t.account_id] || 0) + v; } if (t.type === 'adjust') fixes += c(t.amount); });
    spending(state, today).filter(x => monthOf(x.date) === month).forEach(x => { by[x.cat] = (by[x.cat] || 0) + x.v; });
    const spent = Object.values(by).reduce((s, v) => s + v, 0);
    return { income, spent, kept: income - spent, by, fixes, types, interest };
  }
  const firstMonth = (state, today) => state.transactions.reduce((m, t) => t.date && monthOf(t.date) < m ? monthOf(t.date) : m, monthOf(today));

  /* Running total by day, this month against the one before it */
  function pace(state, month, today) {
    const list = spending(state, today), prev = addMonths(month, -1), now = month === monthOf(today);
    const run = (m, last) => { const day = Array(last).fill(0); list.forEach(x => { if (monthOf(x.date) === m) { const d = +x.date.slice(8); if (d <= last) day[d - 1] += x.v; } }); let sum = 0; return day.map(v => (sum += v)); };
    const cur = run(month, now ? +today.slice(8) : lastDay(month)), old = prev >= firstMonth(state, today) ? run(prev, lastDay(prev)) : null;
    const spent = cur[cur.length - 1], was = old ? old[now ? Math.min(cur.length, old.length) - 1 : old.length - 1] : 0;
    return { cur, old, spent, was, now, prev };
  }

  /* From your last payday to the next one: card bills, and bills you have not paid yet */
  function timeline(state, today) {
    const w = payWindow(state, today), span = Math.max(1, daysBetween(w.last, w.next)), at = d => Math.max(0, Math.min(1, daysBetween(w.last, d) / span)), list = [];
    state.accounts.forEach(a => { if (a.active === false || a.type !== 'card') return; const b = cardBill(state, a, today); if (b.billLeft > 0 && b.due < w.next) list.push({ kind: 'card', id: a.id, name: a.name, date: b.due, amount: b.billLeft }); });
    [monthOf(today), addMonths(monthOf(today), 1)].forEach((m, i) => {
      const cats = categories(state, today, monthOf(today));
      state.categories.forEach(k => {
        if (k.active === false || k.kind !== 'bill' || !Number(k.due_day) || !c(k.target)) return;
        const date = dayIn(m, k.due_day), left = c(k.target) - (i ? 0 : -at0(cats, k.id, m)); if (left > 0 && date >= today && date < w.next) list.push({ kind: 'bill', id: k.id, name: k.name, date, amount: left });
      });
    });
    list.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : b.amount - a.amount);
    return { last: w.last, next: w.next, now: at(today), list: list.map(x => ({ ...x, at: at(x.date) })) };
  }
  const at0 = (cats, id, m) => at(cats, id, m).activity;

  /* Whole percents that always add up to 100 */
  function shares(list) {
    const sum = list.reduce((a, v) => a + v, 0); if (!sum) return list.map(() => 0);
    const out = list.map(v => Math.floor(v / sum * 100)), order = list.map((v, i) => [v / sum * 100 - out[i], i]).sort((a, b) => b[0] - a[0]);
    for (let i = 0, left = 100 - out.reduce((a, v) => a + v, 0); i < left; i++) out[order[i][1]]++;
    return out;
  }

  /* How much of each pay is left on each day after payday, averaged over your last finished pay periods */
  function burn(state, today) {
    const all = paydays(state, today, addMonths(firstMonth(state, today), -1), addMonths(monthOf(today), 1)).map(d => d.date);
    const list = spending(state, today), periods = [];
    for (let i = 0; i < all.length - 1; i++) {
      const [a, b] = [all[i], all[i + 1]]; if (b > today) break;
      // pay can land up to two days early
      const pay = state.transactions.filter(t => t.type === 'income' && t.date >= addDays(a, -2) && t.date < addDays(b, -2)).reduce((s, t) => s + c(t.amount), 0); if (!pay) continue;
      let used = 0; const left = []; for (let d = a; d < b; d = addDays(d, 1)) { list.forEach(x => { if (x.date === d) used += x.v; }); left.push(1 - used / pay); }
      periods.push(left);
    }
    const use = periods.slice(-4); if (!use.length) return null;
    const n = Math.min(...use.map(p => p.length)), left = Array.from({ length: n }, (_, d) => use.reduce((s, p) => s + p[d], 0) / use.length), half = left.findIndex(v => v <= .5);
    return { left, half, periods: use.length };
  }

  /* Each category against its own average over up to three earlier months, to the same day */
  function moves(state, month, today) {
    const first = firstMonth(state, today), past = [1, 2, 3].map(n => addMonths(month, -n)).filter(m => m >= first); if (!past.length) return null;
    const upTo = month === monthOf(today) ? +today.slice(8) : 31, sum = {};
    spending(state, today).forEach(x => { const m = monthOf(x.date); if (+x.date.slice(8) > upTo) return; const o = sum[x.cat] = sum[x.cat] || { now: 0, before: 0 }; if (m === month) o.now += x.v; else if (past.includes(m)) o.before += x.v; });
    return Object.entries(sum).map(([id, o]) => ({ id, diff: Math.round(o.now - o.before / past.length) })).filter(x => Math.abs(x.diff) >= 100).sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));
  }

  /* Split a bill. A null share is worked out: whatever is left, spread evenly. Extra centavos go to the first ones. */
  function shareOut(total, list) {
    const open = list.filter(v => v === null).length, left = total - list.reduce((a, v) => a + (v || 0), 0), each = open ? Math.floor(Math.max(0, left) / open) : 0;
    let extra = open ? Math.max(0, left) - each * open : 0;
    return { shares: list.map(v => v === null ? each + (extra-- > 0 ? 1 : 0) : v), left, ok: open ? left >= 0 : left === 0 };
  }

  /* Read what someone types in an amount field: 1,200 or 900+125+76. Multiply and divide go first. A sign left at the end is ignored. */
  const clean = v => String(v).replace(/[₱,\s]/g, '').replace(/[*xX]/g, '×').replace(/\//g, '÷').replace(/[-–]/g, '−');
  function calc(v) {
    const t = clean(v).replace(/[+−×÷]+$/, '').match(/[+−×÷]|[^+−×÷]+/g) || []; if (!t.length) return String(v).trim() === '' ? 0 : NaN;
    let i = 0;
    const one = () => { let sign = 1; while (t[i] === '−' || t[i] === '+') if (t[i++] === '−') sign = -sign; const x = t[i++]; return /^(\d+\.?\d*|\.\d+)$/.test(x || '') ? sign * +x : NaN; };
    const part = () => { let a = one(); while (t[i] === '×' || t[i] === '÷') a = t[i++] === '×' ? a * one() : a / one(); return a; };
    let sum = part(); while (i < t.length) sum = t[i++] === '+' ? sum + part() : sum - part();
    return isFinite(sum) ? Math.sign(sum) * Math.round(Math.abs(sum) * 100 + 1e-6) / 100 : NaN;
  }
  const isMath = v => /[\d.][+−×÷]/.test(clean(v));
  const group = v => clean(v).replace(/(\.\d+)|(\d+)(\.\d*)?/g, (m, a, b, c) => a || b.replace(/\B(?=(\d{3})+$)/g, ',') + (c || ''));

  /* ---------- Balance check from screenshots ---------- */
  const GENERIC = /^(pay via|paid via|scanned qr|qr|send money|sent via|bills? payment|payment|transfer|received|fund transfer|instapay|pesonet|pos|purchase)\b/i;
  const plainName = t => String(t || '').toLowerCase().replace(/[^a-z]+/g, ' ').trim();
  /* The category you used last time for this shop */
  function guessCat(state, text) {
    const k = plainName(text); if (k.length < 3 || GENERIC.test(k)) return '';
    const hit = state.transactions.filter(t => t.type === 'expense' && t.category_id && plainName(t.merchant).length > 2).sort((a, b) => a.date < b.date ? 1 : -1).find(t => { const m = plainName(t.merchant); return m === k || k.startsWith(m + ' ') || m.startsWith(k + ' '); });
    return hit && state.categories.some(x => x.id === hit.category_id && x.active !== false) ? hit.category_id : '';
  }
  /* Turn what Gemini copied from one screen into signed centavos for one account */
  function readScreen(raw, card, today) {
    const n = v => v === null || v === undefined || v === '' || isNaN(v) ? null : c(v), out = { bank: null, lifetime: n(raw.lifetime_interest), months: {}, parts: [], lines: [] };
    const parts = (raw.parts || []).filter(p => n(p.amount) !== null).map(p => ({ last4: String(p.last4 || ''), v: c(p.amount) }));
    if (card) { if (n(raw.credit_limit) !== null && n(raw.available_credit) !== null) out.bank = n(raw.available_credit) - n(raw.credit_limit); }
    else if (parts.length > 1) out.parts = parts;
    else out.bank = n(raw.balance) !== null ? n(raw.balance) : parts.length ? parts[0].v : null;
    if (/^\d{4}-\d\d$/.test(raw.month || '') && (n(raw.month_interest) !== null || n(raw.month_rewards) !== null)) out.months[raw.month] = { i: n(raw.month_interest), r: n(raw.month_rewards) };
    (raw.lines || []).forEach(l => {
      let date = String(l.date || ''), v = Math.abs(c(l.amount)); if (!/^\d{4}-\d\d-\d\d$/.test(date) || !v || /cancel|fail|declin|void|reject/i.test(l.status || '')) return;
      if (daysBetween(today, date) > 14) date = (date.slice(0, 4) - 1) + date.slice(4);
      const inn = card ? l.sign === 'minus' : l.sign === 'minus' ? false : l.sign === 'plus' ? true : l.direction === 'in';
      out.lines.push({ date, time: String(l.time || ''), text: String(l.text || '').trim(), v: inn ? v : -v, kind: card && l.kind === 'interest' ? 'fee' : l.kind || 'other', other: l.other_account_id || '', cat: l.category_id || '' });
    });
    return out;
  }
  /* Several screens of one account. Overlapping lists repeat lines, so each repeat counts once. */
  function joinScreens(list) {
    const out = { bank: null, lifetime: null, months: {}, parts: [], lines: [] }, most = {};
    list.forEach(x => {
      if (x.bank !== null) out.bank = x.bank; if (x.lifetime !== null) out.lifetime = x.lifetime;
      Object.keys(x.months).forEach(m => { const o = out.months[m] || { i: null, r: null }, w = x.months[m]; out.months[m] = { i: w.i === null ? o.i : w.i, r: w.r === null ? o.r : w.r }; });
      x.parts.forEach(p => { if (!out.parts.some(q => p.last4 && q.last4 ? q.last4 === p.last4 : q.v === p.v && list.length > 1)) out.parts.push(p); });
      const here = {}; x.lines.forEach(l => { const k = [l.date, l.time, l.v, plainName(l.text)].join('|'); here[k] = (here[k] || 0) + 1; if (here[k] > (most[k] || 0)) { most[k] = here[k]; out.lines.push(l); } });
    });
    if (out.parts.length) out.bank = out.parts.reduce((a, p) => a + p.v, 0);
    return out;
  }
  const readDetails = k => { try { return JSON.parse(k.details || '') || {}; } catch (e) { return {}; } };
  const isCashback = t => t.type === 'income' && /cash ?back|reward/i.test(t.merchant || ''), isInterest = t => t.type === 'income' && incomeType(t) === 'Interest';
  const logged = (state, id, is, m) => state.transactions.reduce((a, t) => a + (t.account_id === id && is(t) && (!m || monthOf(t.date) === m) ? c(t.amount) : 0), 0);

  /* What a choice in the check means as a transaction. v is signed: minus left the account. */
  function asTx(state, id, v, pick, more) {
    const [k, ...rest] = String(pick || '').split(':'), x = rest.join(':'), t = { type: '', amount: Math.abs(v) / 100, account_id: id, to_account_id: '', category_id: '', income_type: '', iou_id: '', merchant: '', ...more };
    if (k === 'c') { t.type = v < 0 ? 'expense' : 'refund'; t.category_id = x; }
    else if (k === 'i') { t.type = 'income'; t.income_type = x === 'Cashback' ? 'Misc' : x; if (x === 'Cashback' || x === 'Interest') t.merchant = x; }
    else if (k === 't') { t.type = 'transfer'; t.account_id = v < 0 ? id : x; t.to_account_id = v < 0 ? x : id; t.merchant = ''; }
    else if (k === 'b') { const i = state.ious.find(q => q.id === x); if (!i) return null; t.type = v < 0 ? 'repay_out' : 'repay_in'; t.iou_id = x; t.category_id = v < 0 ? '' : i.category_id; t.merchant = i.person; }
    else if (k === 'fix') { t.type = 'adjust'; t.amount = v / 100; t.merchant = 'Balance fix'; }
    else return null;
    return t;
  }

  /* acc: {accountId: {bank, lifetime, months, parts, lines}}. mine: your choices, by key. */
  function checkAll(state, today, acc, mine) {
    mine = { on: {}, pick: {}, name: {}, ...mine }; const bal = balances(state, today), ids = Object.keys(acc), out = {}, items = [], find = id => state.accounts.find(a => a.id === id);
    const item = o => { o.on = mine.on[o.key] === undefined ? o.on : mine.on[o.key]; if (mine.pick[o.key] !== undefined) o.pick = mine.pick[o.key]; if (mine.name[o.key] !== undefined) o.name = mine.name[o.key]; items.push(o); return o; };
    const when = (d, ...who) => { let x = d > today ? today : d; who.forEach(id => { const a = find(id); if (a && a.opening_date && a.opening_date > x) x = a.opening_date; }); return x; };
    const tx = o => o.merge ? null : asTx(state, o.id, o.v, o.pick, { date: when(o.date, o.id, /^t:/.test(o.pick || '') ? o.pick.slice(2) : ''), merchant: o.name || '', note: o.note || '' });
    /* What an item does to one account */
    const moves = (o, id) => { if (!o.on) return 0; if (o.merge) return o.id === id ? o.v : 0; const t = tx(o); return t ? effects(t).reduce((a, [k, d]) => a + (k === id ? d : 0), 0) : 0; };
    const left = id => out[id].gap - items.reduce((a, o) => a + moves(o, id), 0);

    ids.forEach(id => {
      const a = find(id), x = acc[id], past = state.checks.filter(k => k.account_id === id).sort((p, q) => p.date < q.date ? 1 : p.date > q.date ? -1 : 0), told = past.map(readDetails), base = { life: (told.find(d => d.life !== undefined) || {}).life, m: Object.assign({}, ...told.slice().reverse().map(d => d.m || {})) };
      const ok = (past.find(k => !k.gap) || {}).date || '', o = out[id] = { id, bank: x.bank, app: bal[id], gap: x.bank - bal[id], since: past[0] ? past[0].date : a.opening_date, ok, base, first: false, fewer: 0, short: '' };
      const parts = (told.find(d => d.parts) || {}).parts; if (x.parts && x.parts.length && parts > x.parts.length) o.fewer = parts;
      if (!o.gap) return;
      const cm = monthOf(today), opened = monthOf(a.opening_date || '2000-01'), auto = (key, v, pick, date, note) => v > 0 && item({ key: id + key, id, v, pick, date, note, on: true, auto: true, name: pick.slice(2) });
      let knowI = false, knowR = false, sumI = 0; const cash = [];
      Object.keys(x.months || {}).sort().forEach(m => {
        if (m < opened) return; const w = x.months[m], b = base.m[m] || (m > opened || /-01$/.test(a.opening_date || '-01') ? { i: 0, r: 0 } : null), date = m < cm ? dayIn(m, 31) : today; if (!b) { o.first = true; return; }
        if (w.i !== null) { knowI = true; const v = w.i - (b.i || 0) - logged(state, id, isInterest, m); if (v > 0) { sumI += v; auto(':i' + m, v, 'i:Interest', date, ''); } }
        if (w.r !== null) { knowR = true; const v = w.r - (b.r || 0) - logged(state, id, isCashback, m); if (v > 0) cash.push([m, v, date, w.i || 0]); }
      });
      if (x.lifetime !== null && x.lifetime !== undefined) { if (base.life === undefined) o.first = o.first || !knowI; else { knowI = true; auto(':life', x.lifetime - base.life - logged(state, id, isInterest) - sumI, 'i:Interest', today, ''); } }
      cash.forEach(([m, v, date]) => auto(':r' + m, v, 'i:Cashback', date, ''));
      // if the bank counts interest inside its rewards total, the numbers only meet once it is taken out
      const both = cash.reduce((n, q) => n + q[3], 0); if (cash.length === 1 && both && left(id) === -both && cash[0][1] > both) items.find(q => q.key === id + ':r' + cash[0][0]).v -= both;

      const lines = (x.lines || []).slice(), fresh = l => l.date > (a.opening_date || '') && l.date >= ok, days = {};
      lines.filter(l => ['interest', 'tax'].includes(l.kind) && !knowI && fresh(l)).forEach(l => { const d = days[l.date] = days[l.date] || { v: 0, tax: 0 }; d.v += l.v; if (l.kind === 'tax') d.tax -= l.v; });
      Object.keys(days).sort().forEach(d => { const w = days[d]; if (state.transactions.some(t => t.account_id === id && isInterest(t) && c(t.amount) === w.v && Math.abs(daysBetween(t.date, d)) <= 5)) return; auto(':l' + d, w.v, 'i:Interest', d, w.tax ? `Tax withheld ₱${(w.tax / 100).toFixed(2)}` : ''); });
      const seen = lines.filter(l => !['interest', 'tax'].includes(l.kind) && !(l.kind === 'reward' && knowR)); o.lines = lines.length;
      if (lines.length) { const old = lines.reduce((m, l) => l.date < m ? l.date : m, '9999'), need = ok || a.opening_date || ''; if (old > addDays(need, 1)) o.short = old; }
      // pair each bank line with something you logged: same amount, same direction, within a week
      const mineTx = state.transactions.filter(t => t.date).flatMap(t => effects(t).filter(([k]) => k === id).map(([, v]) => ({ t, v }))), used = new Set();
      o.open = seen.filter(l => l.date >= ok && l.date >= (a.opening_date || '')).filter(l => {
        const hit = mineTx.filter(m => m.v === l.v && !used.has(m) && Math.abs(daysBetween(m.t.date, l.date)) <= 7).sort((p, q) => Math.abs(daysBetween(p.t.date, l.date)) - Math.abs(daysBetween(q.t.date, l.date)))[0]; if (hit) used.add(hit); return !hit;
      });
      o.spare = mineTx.filter(m => !used.has(m)).map(m => m.t);
    });

    /* Lines you have not logged */
    const near = (p, q) => Math.abs(daysBetween(p, q)) <= 7, gone = new Set(), count = {};
    ids.forEach(id => {
      const o = out[id]; if (!o.gap || !left(id) || !o.open) return;
      o.open.forEach(l => {
        if (gone.has(l)) return; const v = l.v, base = [id, l.date, l.time, v].join('|'), key = base + '#' + (count[base] = (count[base] || 0) + 1), clean = GENERIC.test(l.text) ? '' : l.text, it = { key, id, v, date: l.date, text: l.text, name: clean, on: l.date > (find(id).opening_date || ''), pick: '' };
        const twin = ids.filter(k => k !== id).map(k => [k, (out[k].open || []).find(q => q.v === -v && !gone.has(q) && near(q.date, l.date))]).find(q => q[1]);
        const half = !twin && state.transactions.find(t => t.date && near(t.date, l.date) && c(t.amount) === Math.abs(v) && t.account_id !== id && (v < 0 ? ['income', 'refund'] : ['expense']).includes(t.type) && !state.ious.some(q => q.txn_id === t.id) && !items.some(q => q.merge === t.id) && (l.kind === 'transfer' || l.other === t.account_id));
        const owes = !twin && !half && ids.find(k => k !== id && !out[k].open && left(k) === -v);
        if (twin) { gone.add(twin[1]); it.pick = 't:' + twin[0]; if (twin[1].date < it.date) it.date = twin[1].date; }
        else if (half) { it.merge = half.id; }
        else if (owes) it.pick = 't:' + owes;
        else if (l.other && l.other !== id && find(l.other)) it.pick = 't:' + l.other;
        else if (v > 0) it.pick = l.kind === 'payroll' ? 'i:Salary' : l.kind === 'reward' ? 'i:Cashback' : '';
        else { const g = guessCat(state, l.text) || (state.categories.some(k => k.id === l.cat && k.active !== false) ? l.cat : ''); it.pick = g ? 'c:' + g : ''; }
        item(it);
      });
      // when only some of the lines explain the gap, tick just those
      const mineNow = items.filter(q => q.id === id && !q.auto && mine.on[q.key] === undefined), want = mineNow.reduce((a, q) => q.on ? a - q.v : a, 0);
      const need = o.gap - items.reduce((a, q) => a + (mineNow.includes(q) ? 0 : moves(q, id)), 0);
      if (want + need !== 0 && mineNow.length <= 14) { let best = -1, size = -1; for (let b = 0; b < 1 << mineNow.length; b++) { let sum = 0, n = 0; for (let k = 0; k < mineNow.length; k++) if (b >> k & 1) { sum += mineNow[k].v; n++; } if (n && sum === need && n > size) { best = b; size = n; } } if (best >= 0) mineNow.forEach((q, k) => { q.on = !!(best >> k & 1); }); }
    });

    /* Whatever is left. Two equal and opposite gaps are usually a transfer between your accounts. */
    const rest = id => out[id].gap - items.reduce((a, o) => a + (o.on ? (o.merge || !o.pick ? (o.id === id ? o.v : 0) : moves(o, id)) : 0), 0);
    ids.forEach(id => {
      const v = rest(id); if (!v) return; const pair = ids.find(k => k !== id && rest(k) === -v);
      item({ key: 'gap:' + id, id, v, rest: true, on: true, date: today, name: '', pick: pair ? 't:' + pair : 'look' });
    });
    ids.forEach(id => { out[id].left = rest(id); out[id].items = items.filter(o => o.id === id); out[id].from = items.filter(o => o.id !== id && moves(o, id)).map(o => ({ id: o.id, v: moves(o, id) })); });
    return { accounts: out, items, tx };
  }
  /* Remember the bank's running totals, so the next check knows what is new. now: the state after saving. */
  function checkDetails(now, id, x, o, matched) {
    const a = now.accounts.find(q => q.id === id), d = { m: {} };
    if (x.lifetime !== null && x.lifetime !== undefined) d.life = matched || o.base.life === undefined ? x.lifetime - logged(now, id, isInterest) : o.base.life; else if (o.base.life !== undefined) d.life = o.base.life;
    Object.keys(x.months || {}).forEach(m => { const w = x.months[m], b = o.base.m[m] || (m > monthOf(a.opening_date || '2000-01') ? { i: 0, r: 0 } : {}); d.m[m] = { i: w.i !== null && (matched || b.i === undefined) ? w.i - logged(now, id, isInterest, m) : b.i || 0, r: w.r !== null && (matched || b.r === undefined) ? w.r - logged(now, id, isCashback, m) : b.r || 0 }; });
    if (x.parts && x.parts.length) d.parts = Math.max(x.parts.length, matched ? 0 : o.fewer);
    if (!Object.keys(d.m).length) delete d.m;
    return Object.keys(d).length ? JSON.stringify(d) : '';
  }

  /* A matched check is final for its day. Anything you log later with an earlier date explains that balance; it does not change it.
     The same goes for an opening balance. Returns the rows to write so the numbers hold. */
  const madeAt = id => { const m = /^[a-z]+-([0-9a-z]{8})[0-9a-z]{3,5}$/.exec(id || ''), n = m ? parseInt(m[1], 36) : 0; return n > 15e11 && n < 41e11 ? n : 0; };
  function anchor(state, id) { return state.checks.filter(k => k.account_id === id && k.date && !Number(k.gap) && k.bank_balance !== '' && k.bank_balance !== undefined).sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : madeAt(b.id) - madeAt(a.id))[0]; }
  const inCheck = (t, k) => { const made = madeAt(t.id), before = !made || !madeAt(k.id) || made <= madeAt(k.id) + 2000; return t.source === 'check' ? t.date <= k.date && before : t.date < k.date || t.date === k.date && before; };
  function settle(state) {
    const ops = [], on = id => state.transactions.filter(t => t.date).flatMap(t => effects(t).filter(([k]) => k === id).map(([, v]) => ({ t, v })));
    state.accounts.forEach(a => {
      const all = on(a.id); let open = c(a.opening_balance);
      const early = a.opening_date ? all.filter(x => x.t.date < a.opening_date) : [];
      if (early.length) { open -= early.reduce((s, x) => s + x.v, 0); ops.push({ tab: 'accounts', op: 'put', row: { ...a, opening_balance: open / 100, opening_date: early.map(x => x.t.date).sort()[0] } }); }
      const k = anchor(state, a.id); if (!k) return;
      const diff = c(k.bank_balance) - open - all.filter(x => inCheck(x.t, k)).reduce((s, x) => s + x.v, 0); if (!diff) return;
      const old = state.transactions.filter(t => t.type === 'adjust' && t.account_id === a.id && t.date === k.date && inCheck(t, k)).pop(), v = (old ? c(old.amount) : 0) + diff;
      if (old && !v) ops.push({ tab: 'transactions', op: 'delete', row: { id: old.id } });
      else ops.push({ tab: 'transactions', op: 'put', row: { ...(old || { id: 'fix-' + k.id, date: k.date, type: 'adjust', account_id: a.id, to_account_id: '', category_id: '', merchant: 'Balance fix', note: '', reference: '', iou_id: '', source: 'check', income_type: '' }), amount: v / 100, updated: new Date().toISOString() } });
    });
    return ops;
  }
  /* The date from which an account's balance is already settled, if this entry falls before it */
  function settledBy(state, id, date) { const a = state.accounts.find(x => x.id === id), k = anchor(state, id); return !a || !date ? '' : k && date < k.date ? k.date : a.opening_date && date < a.opening_date ? a.opening_date : ''; }

  const api = { settle, settledBy, incomeTypes, guessType, incomeType, paydays, guessCat, readScreen, joinScreens, checkAll, checkDetails, timeline, shares, calc, isMath, group, shareOut, c, addDays, daysBetween, addMonths, monthOf, lastDay, dayIn, effects, balances, ious, people, pot, categories, at, toAssign, payDate, payWindow, cardBill, safeToSpend, goal, autoAssign, findMatches, spending, monthReport, firstMonth, pace, burn, moves };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Money = api;
})(typeof self !== 'undefined' ? self : this);
