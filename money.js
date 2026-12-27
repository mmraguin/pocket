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
  function payDate(day, rule) {
    const w = utc(day).getUTCDay();
    if (w !== 0 && w !== 6 || rule === 'same') return day;
    if (rule === 'monday') return addDays(day, w === 6 ? 2 : 1);
    return addDays(day, w === 6 ? -1 : -2);
  }
  function payWindow(state, today) {
    const days = String(state.settings.pay_days || '12,27').split(',').map(Number).filter(n => n >= 1 && n <= 31);
    const all = [], cm = monthOf(today);
    [-1, 0, 1, 2].forEach(n => days.forEach(d => all.push(payDate(dayIn(addMonths(cm, n), d), state.settings.weekend_rule || 'friday'))));
    all.sort();
    return { last: all.filter(d => d <= today).pop(), next: all.find(d => d > today) };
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

  /* Overspending and bills due before next payday first, then other due dates, daily spending, savings. */
  function autoAssign(state, today, month) {
    let left = toAssign(state, today);
    const cats = categories(state, today, month), next = payWindow(state, today).next, plan = [];
    state.categories.filter(k => k.active !== false).map(k => {
      const n = at(cats, k.id, month), target = c(k.target), due = Number(k.due_day) ? dayIn(month, k.due_day) : '';
      const need = Math.max(k.kind === 'save' ? target - n.assigned : target - n.carry - n.assigned, -n.available, 0);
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
      const a = ref(t.reference), b = ref(d.reference), near = Math.abs(daysBetween(t.date, d.date)) <= 1 && c(t.amount) === c(d.amount);
      if (a && b && a === b) { dupes.push(t); return; }
      if (!near) return;
      const same = flow(t).some(([id, v]) => flow(d).some(([i2, v2]) => id === i2 && Math.sign(v) === Math.sign(v2)));
      if (same && !(a && b)) { dupes.push(t); return; }
      const out = x => x.type === 'expense', inn = x => x.type === 'income' || x.type === 'refund';
      if ((out(t) && inn(d) || inn(t) && out(d)) && t.account_id && d.account_id && t.account_id !== d.account_id && !state.ious.some(i => i.txn_id === t.id)) pairs.push(t);
    });
    return { dupes, pairs };
  }

  /* Spending counts your share only. Repayments from friends are never income. */
  function monthReport(state, month, today) {
    const shared = {};
    ious(state, today).forEach(i => { if (i.txn_id && i.direction !== 'i_owe') shared[i.txn_id] = (shared[i.txn_id] || 0) + (i.forgiven ? Math.min(i.paid, i.total) : i.total); });
    const by = {}; let income = 0, fixes = 0;
    until(state, today).filter(t => monthOf(t.date) === month).forEach(t => {
      let v = 0;
      if (t.type === 'income') income += c(t.amount);
      else if (t.type === 'adjust') fixes += c(t.amount);
      else if (t.type === 'expense') v = c(t.amount) - (shared[t.id] || 0);
      else if (t.type === 'friend_paid') v = c(t.amount);
      else if (t.type === 'refund') v = -c(t.amount);
      if (v) by[t.category_id || ''] = (by[t.category_id || ''] || 0) + v;
    });
    const spent = Object.values(by).reduce((s, v) => s + v, 0);
    return { income, spent, kept: income - spent, by, fixes };
  }

  const api = { c, addDays, daysBetween, addMonths, monthOf, lastDay, dayIn, effects, balances, ious, people, pot, categories, at, toAssign, payDate, payWindow, cardBill, safeToSpend, autoAssign, findMatches, monthReport };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Money = api;
})(typeof self !== 'undefined' ? self : this);
