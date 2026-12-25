// Shanghai Metro pass optimizer: dynamic programming over days.
// State: remaining pass trips, pass expiry (day index), direct-pay cumulative
// this calendar month (capped at the 90 yuan discount threshold).
(function (global) {
  'use strict';
  var TIERS = [
    { count: 35, price: 190 },
    { count: 45, price: 210 },
    { count: 60, price: 270 },
    { count: 90, price: 390 }
  ];
  var THRESHOLD = 90, DISCOUNT = 0.9, VALID_DAYS = 30; // activation day + 30

  function directCost(cum, fareSum) {
    if (fareSum <= 0) return 0;
    if (cum >= THRESHOLD) return fareSum * DISCOUNT;
    if (cum + fareSum <= THRESHOLD) return fareSum;
    return (THRESHOLD - cum) + (cum + fareSum - THRESHOLD) * DISCOUNT;
  }

  // tripsByDay: [{date:'YYYY-MM-DD', fares:[7,7]}]
  // initial: {remaining, expiryIdx (index into tripsByDay, may be -1), directCum}
  function optimize(tripsByDay, initial, tiers) {
    tiers = tiers || TIERS;
    var n = tripsByDay.length;
    var init = {
      cost: 0,
      rem: initial.remaining || 0,
      expiry: (initial.remaining > 0 ? initial.expiryIdx : -1),
      dc: Math.min(THRESHOLD, initial.directCum || 0),
      prev: null, act: null
    };
    var layers = [];
    var states = new Map();
    states.set(key(init), init);

    function key(s) { return s.rem + '|' + s.expiry + '|' + Math.floor(s.dc / 15); } // dc bucketed: discount effect is small

    for (var i = 0; i < n; i++) {
      var fares = (tripsByDay[i].fares || []).slice().sort(function (a, b) { return b - a; });
      var next = new Map();
      var monthEnd = (i + 1 < n) &&
        tripsByDay[i + 1].date.slice(0, 7) !== tripsByDay[i].date.slice(0, 7);

      states.forEach(function (s) {
        var rem = s.rem, expiry = s.expiry;
        if (expiry < i) { rem = 0; expiry = -1; }
        var buys = [{ rem: rem, expiry: expiry, price: 0, tier: null }];
        if (rem === 0 && fares.length > 0) {
          tiers.forEach(function (t) {
            buys.push({ rem: t.count, expiry: i + VALID_DAYS, price: t.price, tier: t });
          });
        }
        buys.forEach(function (b) {
          var maxK = Math.min(b.rem, fares.length);
          var ks = {};
          ks[maxK] = true;               // use pass as much as possible
          if (fares.every(function (f) { return f === fares[0]; })) ks[0] = true; // skip day (alignment)
          // use pass only for trips at/above the top fare tier of the day
          var hi = 0;
          while (hi < fares.length && fares[hi] >= (fares[0] || 0)) hi++;
          ks[Math.min(b.rem, hi)] = true;
          Object.keys(ks).forEach(function (kStr) {
            var k = Number(kStr);
            if (b.tier && k === 0) return; // activating early without using is never better
            var directFares = fares.slice(k);
            var fareSum = directFares.reduce(function (a, x) { return a + x; }, 0);
            var dcost = directCost(s.dc, fareSum);
            var rem2 = b.rem - k;
            var ns = {
              cost: s.cost + b.price + dcost,
              rem: rem2,
              expiry: rem2 > 0 ? b.expiry : -1,
              dc: monthEnd ? 0 : Math.min(THRESHOLD, s.dc + fareSum),
              prev: s,
              act: {
                date: tripsByDay[i].date,
                activate: b.tier ? { count: b.tier.count, price: b.tier.price } : null,
                passUsed: k,
                directCount: directFares.length,
                directCost: Math.round(dcost * 10) / 10,
                remainingAfter: rem2
              }
            };
            var kk = key(ns);
            var old = next.get(kk);
            if (!old || ns.cost < old.cost) next.set(kk, ns);
          });
        });
      });

      // Pareto prune: A dominates B if cost<=, rem>=, expiry>=, dc>=
      var arr = Array.from(next.values()).sort(function (a, b) { return a.cost - b.cost; });
      var kept = [];
      for (var j = 0; j < arr.length; j++) {
        var s2 = arr[j], dominated = false;
        for (var q = 0; q < kept.length; q++) {
          var a2 = kept[q];
          if (a2.rem >= s2.rem && a2.expiry >= s2.expiry && a2.dc >= s2.dc) {
            dominated = true; break;
          }
        }
        if (!dominated) kept.push(s2);
      }
      states = new Map();
      kept.forEach(function (s3) { states.set(key(s3), s3); });
      layers.push(states.size);
    }

    var best = null;
    states.forEach(function (s) { if (!best || s.cost < best.cost) best = s; });
    var daily = [];
    for (var cur = best; cur && cur.act; cur = cur.prev) daily.push(cur.act);
    daily.reverse();
    return {
      cost: Math.round(best.cost * 10) / 10,
      daily: daily,
      activations: daily.filter(function (d) { return d.activate; })
        .map(function (d) { return { date: d.date, count: d.activate.count, price: d.activate.price }; }),
      directTrips: daily.reduce(function (a, d) { return a + d.directCount; }, 0),
      passTrips: daily.reduce(function (a, d) { return a + d.passUsed; }, 0),
      maxStates: Math.max.apply(null, layers.concat([0]))
    };
  }

  // Cost if never buying a pass (direct pay with monthly 90-yuan 10% discount).
  function allDirectCost(tripsByDay, initialDirectCum) {
    var dc = initialDirectCum || 0, total = 0;
    tripsByDay.forEach(function (day, i) {
      var sum = (day.fares || []).reduce(function (a, x) { return a + x; }, 0);
      total += directCost(dc, sum);
      dc = Math.min(THRESHOLD, dc + sum);
      if (i + 1 < tripsByDay.length &&
          tripsByDay[i + 1].date.slice(0, 7) !== day.date.slice(0, 7)) dc = 0;
    });
    return Math.round(total * 10) / 10;
  }

  var api = { TIERS: TIERS, optimize: optimize, allDirectCost: allDirectCost, directCost: directCost };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.MetroOptimizer = api;
})(typeof window !== 'undefined' ? window : globalThis);
