/* Made-up numbers for trying the app before you connect your sheet. */
self.makeDemo = function (today) {
  'use strict';
  const M = self.Money, cm = M.monthOf(today), pm = M.addMonths(cm, -1), start = M.dayIn(M.addMonths(cm, -3), 1);
  const row = (id, name, group, kind, target, due_day, sort) => ({ id, name, group, kind, target, due_day, active: true, sort });
  const goal = (id, name, target, goal_date, goal_monthly, goal_repeat, sort) => ({ id, name, group: 'Goals', kind: 'save', target, due_day: '', active: true, sort, goal_type: 'balance', goal_date, goal_monthly, goal_repeat });
  const SAVED = { 'car-insurance': [4000, 2000], christmas: [1200, 1500], 'emergency-fund': [12000, 3000], travel: [8000, 2500] };
  const d = { settings: [{ key: 'pay_days', value: '12,27' }, { key: 'income_types', value: 'Sideline,Gift' }],
    accounts: [
      { id: 'maribank', name: 'Maribank', type: 'bank', opening_balance: 26000, opening_date: start, active: true, sort: 1 },
      { id: 'gcash', name: 'GCash', type: 'ewallet', opening_balance: 3200, opening_date: start, active: true, sort: 2 },
      { id: 'cash', name: 'Cash', type: 'cash', opening_balance: 1500, opening_date: start, active: true, sort: 3 },
      { id: 'unionbank-credit', name: 'UnionBank Credit', type: 'card', opening_balance: 0, opening_date: start, cutoff_day: 15, due_day: 31, active: true, sort: 4 }],
    categories: [row('rent', 'Rent', 'Bills', 'bill', 12000, 5, 1), row('electricity', 'Electricity', 'Bills', 'bill', 2800, 18, 2), row('internet', 'Internet', 'Bills', 'bill', 1699, 22, 3),
      row('groceries', 'Groceries', 'Daily', 'spend', 8000, '', 4), row('eating-out', 'Eating out', 'Daily', 'spend', 5000, '', 5), row('transport', 'Transport', 'Daily', 'spend', 2500, '', 6),
      row('health', 'Health', 'Personal', 'spend', 1500, '', 7), row('shopping', 'Shopping', 'Personal', 'spend', 2500, '', 8), row('subscriptions', 'Subscriptions', 'Personal', 'bill', 549, 10, 9),
      goal('car-insurance', 'Car insurance', 12000, M.addMonths(cm, 3), '', true, 10), goal('christmas', 'Christmas', 19000, M.addMonths(cm, 9), '', true, 11),
      goal('emergency-fund', 'Emergency fund', 60000, '', 3000, false, 12), goal('travel', 'Travel', 25000, M.addMonths(cm, 5), '', false, 13)],
    transactions: [], budget: [], ious: [], checks: [], past: [] };
  let n = 0; const id = p => p + '-demo-' + (++n);
  const tx = (date, type, amount, account_id, category_id, merchant, more) => { if (date > today) return null; const t = { id: id('tx'), date, type, amount, account_id, to_account_id: '', category_id, merchant, note: '', reference: '', iou_id: '', source: 'demo', ...more }; d.transactions.push(t); return t; };
  [M.addMonths(cm, -2), pm, cm].forEach((m, x) => {
    const i = x === 2;
    const on = x => M.dayIn(m, x);
    d.categories.filter(k => !i || today >= on(12) || k.kind === 'bill').forEach(k => d.budget.push({ id: id('bud'), month: m, from_category_id: '', to_category_id: k.id, amount: SAVED[k.id] ? SAVED[k.id][x ? 1 : 0] : k.target, source: 'demo' }));
    tx(on(12), 'income', 24000, 'maribank', '', 'Payroll', { income_type: 'Salary' }); tx(on(27), 'income', 24000, 'maribank', '', 'Payroll', { income_type: 'Salary' });
    tx(on(5), 'expense', 12000, 'maribank', 'rent', 'Rent'); tx(on(18), 'expense', 2640.35, 'gcash', 'electricity', 'Meralco');
    tx(on(17), 'transfer', 6000, 'maribank', '', 'Top up', { to_account_id: 'gcash' }); tx(on(22), 'expense', 1699, 'gcash', 'internet', 'Converge');
    tx(on(3), 'expense', 2145.5, 'unionbank-credit', 'groceries', 'SM Supermarket'); tx(on(14), 'expense', 1890, 'unionbank-credit', 'groceries', 'Landers'); tx(on(20), 'expense', 1320.75, 'unionbank-credit', 'groceries', 'Puregold');
    tx(on(8), 'expense', 680, 'gcash', 'eating-out', 'Ramen Nagi'); tx(on(16), 'expense', 245, 'gcash', 'transport', 'Grab'); tx(on(23), 'expense', 310, 'gcash', 'transport', 'Grab');
    tx(on(10), 'expense', 549, 'unionbank-credit', 'subscriptions', 'Netflix'); tx(on(19), 'expense', i ? 2950 : 1200, 'unionbank-credit', 'shopping', 'Uniqlo');
    if (!i) tx(on(31), 'transfer', 4000, 'maribank', '', 'Card payment', { to_account_id: 'unionbank-credit' });
  });
  const day = M.addDays(today, -4);
  const dinner = tx(day, 'expense', 3000, 'unionbank-credit', 'eating-out', 'Manam');
  ['Ana', 'Paolo'].forEach(p => d.ious.push({ id: id('iou'), date: day, person: p, direction: 'owed_to_me', amount: 1000, category_id: 'eating-out', note: 'Manam', txn_id: dinner.id, forgiven: false }));
  const lunch = tx(M.addDays(today, -2), 'friend_paid', 420, '', 'eating-out', 'Lunch');
  d.ious.push({ id: id('iou'), date: lunch.date, person: 'Bea', direction: 'i_owe', amount: 420, category_id: 'eating-out', note: 'Lunch', txn_id: lunch.id, forgiven: false });
  return d;
};

/* Pretend screenshots for the sample data: Maribank earned interest and cashback, GCash has one missed purchase. */
self.makeDemoScreen = function (s, today, list) {
  'use strict';
  const M = self.Money, b = M.balances(s, today), n = self.makeDemoScreen.n = (self.makeDemoScreen.n || 0) + 1, m = M.monthOf(today), v = id => b[id] / 100, none = { parts: [], lines: [] };
  if (list) return { ...none, account_id: list, lines: [{ date: today, time: '', text: 'Pay via Scanned QR', amount: 185, sign: 'minus', direction: 'out', kind: 'other' }] };
  return [{ ...none, account_id: 'maribank', bank_name: 'Maribank', balance: +(v('maribank') + 96.4).toFixed(2) }, { ...none, account_id: 'maribank', bank_name: 'Maribank', month: m, month_interest: 61.9, month_rewards: 34.5 },
    { ...none, account_id: 'gcash', bank_name: 'GCash', balance: +(v('gcash') - 185).toFixed(2) }, { ...none, account_id: 'unionbank-credit', bank_name: 'UnionBank Credit', credit_limit: 100000, available_credit: +(100000 + v('unionbank-credit')).toFixed(2) },
    { ...none, account_id: '', bank_name: 'BDO', balance: 4575.03 }][(n - 1) % 5];
};
