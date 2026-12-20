"use strict";
/* Run from the repository folder with: node --test tests/*.test.js
   Expected figures below are typed in by hand, not worked out by the code under test. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const calc = require("../calculator.js");
const data = require("../pricing-data.js");

const base = {
  monthlyPrice: 19, annualPrice: 179, periodMonths: 12, standardTrial: 1, longerTrial: 2,
  startDate: "2027-01-01", codePercent: 0, codePayments: 1, codeAppliesTo: "both", taxPercent: 0
};
const run = (changes) => calc.calculate({ ...base, ...changes });
const prices = (id) => {
  const plan = data.plans.find((p) => p.id === id);
  return { monthlyPrice: plan.monthly, annualPrice: plan.annual };
};

test("pricing data matches the published prices checked on 20 December 2026", () => {
  assert.deepEqual(data.plans.map((p) => [p.id, p.monthly, p.annual, p.orders]), [
    ["standard", 19, 179, 3000], ["professional", 29, 279, 6000],
    ["business", 39, 369, 15000], ["enterprise", 79, 759, 50000]
  ]);
});

test("monthly billing: first-year cost for every plan, one and two free months", () => {
  const expected = { standard: [20900, 19000], professional: [31900, 29000], business: [42900, 39000], enterprise: [86900, 79000] };
  for (const [id, [standard, longer]] of Object.entries(expected)) {
    const { scenarios } = run(prices(id));
    assert.equal(scenarios.monthlyStandard.total, standard, id);
    assert.equal(scenarios.monthlyLonger.total, longer, id);
    assert.equal(scenarios.monthlyStandard.count, 11);
    assert.equal(scenarios.monthlyLonger.count, 10);
  }
});

test("yearly billing: the first-year invoice is the same with either trial", () => {
  const expected = { standard: 17900, professional: 27900, business: 36900, enterprise: 75900 };
  for (const [id, total] of Object.entries(expected)) {
    const { scenarios } = run(prices(id));
    assert.equal(scenarios.annualStandard.total, total, id);
    assert.equal(scenarios.annualLonger.total, total, id);
    assert.equal(scenarios.annualLonger.count, 1);
  }
});

test("yearly discount against twelve monthly payments", () => {
  const expected = { standard: [4900, "21.5"], professional: [6900, "19.8"], business: [9900, "21.2"], enterprise: [18900, "19.9"] };
  for (const [id, [saving, percent]] of Object.entries(expected)) {
    const result = run(prices(id));
    assert.equal(result.annualDiscount, saving, id);
    assert.equal(result.annualDiscountPercent.toFixed(1), percent, id);
  }
});

test("yearly price per month matches the rounded figures sellerboard shows", () => {
  const shown = { standard: 15, professional: 23, business: 31, enterprise: 63 };
  for (const [id, dollars] of Object.entries(shown)) assert.equal(Math.round(run(prices(id)).annualPerMonth / 100), dollars, id);
});

test("yearly billing becomes cheaper at the tenth monthly payment on every plan", () => {
  for (const plan of data.plans) assert.equal(run(prices(plan.id)).breakEvenPayments, 10, plan.id);
  assert.equal(calc.breakEvenPayments(1000, 10000), 11, "an exact tie isn't cheaper yet");
});

test("longer trial: avoids one monthly payment but only delays the yearly invoice", () => {
  const result = run();
  assert.equal(result.avoidedByLongerTrial, 1900);
  assert.equal(result.annualInvoiceDelayMonths, 1);
  assert.equal(result.scenarios.annualStandard.firstPaymentDate, "2027-02-01");
  assert.equal(result.scenarios.annualLonger.firstPaymentDate, "2027-03-01");
  assert.equal(result.scenarios.annualLonger.total, result.scenarios.annualStandard.total);
});

test("months paid ahead on yearly billing", () => {
  const { scenarios } = run();
  assert.equal(scenarios.annualStandard.monthsPaidAhead, 1);
  assert.equal(scenarios.annualLonger.monthsPaidAhead, 2);
  assert.equal(scenarios.monthlyLonger.monthsPaidAhead, 0);
  assert.equal(run({ periodMonths: 6 }).scenarios.annualLonger.monthsPaidAhead, 8);
});

test("yearly renewal falls on the right side of the period", () => {
  assert.equal(calc.annualPayments(13, 1), 1);
  assert.equal(calc.annualPayments(14, 1), 2);
  assert.equal(calc.annualPayments(14, 2), 1);
  assert.equal(calc.annualPayments(15, 2), 2);
  assert.equal(run({ periodMonths: 26 }).scenarios.annualLonger.total, 35800);
});

test("no payment when the period ends inside the trial", () => {
  const { scenarios } = run({ periodMonths: 1 });
  for (const s of Object.values(scenarios)) { assert.equal(s.total, 0); assert.equal(s.count, 0); assert.equal(s.monthsPaidAhead, 0); }
  assert.equal(run({ periodMonths: 2 }).scenarios.monthlyLonger.total, 0);
  assert.equal(run({ periodMonths: 2 }).scenarios.monthlyStandard.total, 1900);
});

test("no trial at all", () => {
  const { scenarios } = run({ standardTrial: 0, longerTrial: 0 });
  assert.equal(scenarios.monthlyStandard.total, 22800);
  assert.equal(scenarios.annualStandard.total, 17900);
  assert.equal(scenarios.monthlyStandard.firstPaymentDate, "2027-01-01");
});

test("zero prices don't break anything", () => {
  const result = run({ monthlyPrice: 0, annualPrice: 0 });
  assert.equal(result.ok, true);
  assert.equal(result.scenarios.monthlyLonger.total, 0);
  assert.equal(result.breakEvenPayments, null);
  assert.equal(result.annualDiscountPercent, 0);
});

test("yearly invoice dearer than twelve months shows no discount", () => {
  assert.equal(run({ annualPrice: 240 }).annualDiscount, -1200);
});

test("discount code covers only the payments it says it covers", () => {
  const one = run({ codePercent: 60, codePayments: 1 });
  assert.equal(one.scenarios.monthlyLonger.codeDiscount, 1140);
  assert.equal(one.scenarios.monthlyLonger.total, 17860);
  assert.equal(one.scenarios.annualLonger.total, 7160);
  const monthlyOnly = run({ codePercent: 20, codePayments: 3, codeAppliesTo: "monthly" });
  assert.equal(monthlyOnly.scenarios.monthlyLonger.codeDiscount, 1140);
  assert.equal(monthlyOnly.scenarios.annualLonger.codeDiscount, 0);
  const all = run({ codePercent: 100, codePayments: 60 });
  assert.equal(all.scenarios.monthlyLonger.total, 0);
  assert.equal(run({ codePercent: 50, codePayments: 0 }).scenarios.monthlyLonger.codeDiscount, 0);
});

test("tax is added to each payment after any discount", () => {
  const { scenarios } = run({ taxPercent: 20 });
  assert.equal(scenarios.monthlyLonger.payments[0].tax, 380);
  assert.equal(scenarios.monthlyLonger.total, 22800);
  assert.equal(scenarios.annualLonger.total, 21480);
  assert.equal(run({ taxPercent: 20, codePercent: 50, codePayments: 1 }).scenarios.monthlyLonger.payments[0].total, 1140);
});

test("prices with pence or cents don't drift", () => {
  const { scenarios } = run({ monthlyPrice: 19.99, periodMonths: 60, longerTrial: 1 });
  assert.equal(scenarios.monthlyStandard.total, 117941);
  assert.equal(calc.toCents(0.1 + 0.2), 30);
});

test("payment dates handle short months, leap years and year ends", () => {
  assert.equal(calc.addMonths("2027-01-31", 1), "2027-02-28");
  assert.equal(calc.addMonths("2028-01-31", 1), "2028-02-29");
  assert.equal(calc.addMonths("2026-12-20", 2), "2027-02-20");
  const dates = run({ startDate: "2027-01-31", periodMonths: 5 }).scenarios.monthlyLonger.payments.map((p) => p.date);
  assert.deepEqual(dates, ["2027-03-31", "2027-04-30", "2027-05-31"]);
});

test("invalid input is refused with a reason, never a number", () => {
  const bad = [
    { monthlyPrice: -1 }, { monthlyPrice: NaN }, { monthlyPrice: Infinity }, { monthlyPrice: "19" }, { annualPrice: 100001 },
    { periodMonths: 0 }, { periodMonths: -3 }, { periodMonths: 61 }, { periodMonths: 1.5 }, { standardTrial: 13, longerTrial: 13 },
    { standardTrial: 3, longerTrial: 2 }, { codePercent: 101 }, { codePercent: -5 }, { codePayments: 1.5 }, { taxPercent: 51 },
    { codeAppliesTo: "weekly" }, { startDate: "" }, { startDate: "2027-02-30" }, { startDate: "2027-13-01" }, { startDate: undefined }
  ];
  for (const changes of bad) {
    const result = run(changes);
    assert.equal(result.ok, false, JSON.stringify(changes));
    assert.ok(result.errors.length > 0);
    assert.equal(result.scenarios, undefined);
  }
});

test("largest allowed input still gives a whole number of cents", () => {
  const { scenarios } = run({ monthlyPrice: 100000, periodMonths: 60, taxPercent: 50 });
  assert.equal(scenarios.monthlyStandard.total, 885000000);
  assert.ok(Number.isSafeInteger(scenarios.monthlyStandard.total));
});

test("plan suggestion respects every published limit", () => {
  const pick = (usage) => calc.suggestPlan(data.plans, usage);
  assert.equal(pick({ orders: 0 }).id, "standard");
  assert.equal(pick({ orders: 3000, reviewRequests: 150 }).id, "standard");
  assert.equal(pick({ orders: 3001 }).id, "professional");
  assert.equal(pick({ orders: 500, reviewRequests: 151 }).id, "professional");
  assert.equal(pick({ orders: 500, extraUsers: 3 }).id, "business");
  assert.equal(pick({ orders: 500, extraAccounts: 9 }).id, "enterprise");
  assert.equal(pick({ orders: 50001 }), null);
  assert.equal(pick({ orders: -1 }), undefined);
  assert.equal(pick({ orders: NaN }), undefined);
});

test("the calculator makes no network requests and stores nothing", () => {
  const root = path.join(__dirname, "..");
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const script = fs.readFileSync(path.join(root, "calculator.js"), "utf8");
  const css = fs.readFileSync(path.join(root, "styles.css"), "utf8");
  assert.doesNotMatch(html, /(src|href|action)\s*=\s*["'](https?:)?\/\//i);
  assert.doesNotMatch(script, /fetch\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource|import\(|localStorage|sessionStorage|document\.cookie|indexedDB/);
  assert.doesNotMatch(css, /@import|url\(/i);
});

test("page: every element the script asks for exists, and none hides a form method", () => {
  const root = path.join(__dirname, "..");
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const script = fs.readFileSync(path.join(root, "calculator.js"), "utf8");
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length, "duplicate id");
  // An element with id="reset" inside a form replaces form.reset() and breaks the page.
  for (const name of ["reset", "submit", "elements", "action", "length"]) assert.ok(!ids.includes(name), name);
  const wanted = [...script.matchAll(/(?:\$|numberFrom|set)\("([A-Za-z-]+)"\s*[,)]/g)].map((m) => m[1]);
  for (const prefix of ["ms", "ml", "as", "al"]) for (const part of ["Trial", "Total", "Count", "First", "Average", "Ahead"]) wanted.push(prefix + part);
  for (const key of ["orders", "reviewRequests", "extraAccounts", "extraUsers"]) wanted.push("use-" + key);
  for (const id of wanted) assert.ok(ids.includes(id), "missing id: " + id);
});

test("README price table and date match the pricing data", () => {
  const readme = fs.readFileSync(path.join(__dirname, "..", "README.md"), "utf8");
  for (const plan of data.plans) {
    const saving = plan.monthly * 12 - plan.annual;
    const percent = (saving / (plan.monthly * 12) * 100).toFixed(1);
    const row = `| ${plan.name} | $${plan.monthly} | $${plan.annual} | $${saving} (${percent}%) | ${plan.orders.toLocaleString("en-GB")} |`;
    assert.ok(readme.includes(row), row);
  }
  const date = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(data.checkedOn));
  assert.ok(readme.includes(date), date);
});
