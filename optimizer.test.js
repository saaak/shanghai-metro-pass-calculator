const assert = require('assert');
const { optimize, allDirectCost } = require('./optimizer.js');

const hol = new Set();
const makeup = new Set(['2027-01-31','2027-02-14','2027-05-08','2027-09-26','2027-10-09']);
for (const [a, b] of [['2027-01-01','2027-01-03'],['2027-02-05','2027-02-13'],
  ['2027-04-03','2027-04-05'],['2027-05-01','2027-05-05'],['2027-06-09','2027-06-09'],
  ['2027-09-15','2027-09-15'],['2027-10-01','2027-10-07']]) {
  for (let d = new Date(a + 'T12:00:00'); d <= new Date(b + 'T12:00:00'); d.setDate(d.getDate() + 1))
    hol.add(d.toISOString().slice(0, 10));
}
function days(start, end, weekendTrips = 0, weekendFare = 7) {
  const out = [];
  for (let d = new Date(start + 'T12:00:00'); d <= new Date(end + 'T12:00:00'); d.setDate(d.getDate() + 1)) {
    const iso = d.toISOString().slice(0, 10), wd = d.getDay();
    const work = makeup.has(iso) || (!hol.has(iso) && wd >= 1 && wd <= 5);
    out.push({ date: iso, fares: work ? [7, 7] : Array(weekendTrips).fill(weekendFare) });
  }
  return out;
}

// 2027 pure commute, 7 yuan: known optimum 2416
let t = days('2027-01-01', '2027-12-31');
let r = optimize(t, { remaining: 0, expiryIdx: -1, directCum: 0 });
assert.strictEqual(r.cost, 2416, `expected 2416, got ${r.cost}`);
assert.strictEqual(r.directTrips, 18);
assert.ok(allDirectCost(t, 0) > 3200);

// Weekend trips at same fare make bigger passes worthwhile and still beat direct
t = days('2027-01-01', '2027-12-31', 2, 7);
r = optimize(t, { remaining: 0, expiryIdx: -1, directCum: 0 });
assert.ok(r.cost < allDirectCost(t, 0));
assert.ok(r.activations.some(a => a.count >= 60));

// Starting later changes the plan and total
t = days('2027-03-01', '2027-12-31');
r = optimize(t, { remaining: 0, expiryIdx: -1, directCum: 0 });
assert.ok(r.cost > 0 && r.cost < allDirectCost(t, 0));

console.log('optimizer tests passed');
