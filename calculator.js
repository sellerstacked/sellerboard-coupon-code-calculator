/*
 * sellerboard savings calculator (unofficial).
 *
 * The first half is plain arithmetic with no page access, so the tests can
 * run it in Node. The second half connects it to index.html.
 * Money is held in whole cents to avoid rounding drift.
 */
(function (root) {
  "use strict";

  const LIMITS = { price: 100000, months: 60, trial: 12, percent: 100, tax: 50 };

  // ---------- Arithmetic ----------

  const toCents = (amount) => Math.round(amount * 100);

  /** Number of monthly payments that fall inside the period. */
  function monthlyPayments(periodMonths, trialMonths) {
    return Math.max(0, periodMonths - trialMonths);
  }

  /** Number of yearly invoices that fall inside the period. */
  function annualPayments(periodMonths, trialMonths) {
    return periodMonths > trialMonths ? Math.ceil((periodMonths - trialMonths) / 12) : 0;
  }

  /** First number of monthly payments that costs more than one yearly invoice. */
  function breakEvenPayments(monthlyCents, annualCents) {
    return monthlyCents > 0 ? Math.floor(annualCents / monthlyCents) + 1 : null;
  }

  /** Adds whole months to a YYYY-MM-DD date, using the last day of short months. */
  function addMonths(isoDate, months) {
    const [year, month, day] = isoDate.split("-").map(Number);
    const firstOfTarget = new Date(Date.UTC(year, month - 1 + months, 1));
    const lastDay = new Date(Date.UTC(firstOfTarget.getUTCFullYear(), firstOfTarget.getUTCMonth() + 1, 0)).getUTCDate();
    firstOfTarget.setUTCDate(Math.min(day, lastDay));
    return firstOfTarget.toISOString().slice(0, 10);
  }

  /** True for a real calendar date written as YYYY-MM-DD. */
  function isRealDate(isoDate) {
    return /^\d{4}-\d{2}-\d{2}$/.test(isoDate) && addMonths(isoDate, 0) === isoDate;
  }

  /** Cost of one way of paying over the period. */
  function scenario(input, billing, trialMonths) {
    const yearly = billing === "annual";
    const price = toCents(yearly ? input.annualPrice : input.monthlyPrice);
    const count = (yearly ? annualPayments : monthlyPayments)(input.periodMonths, trialMonths);
    const codeApplies = input.codePercent > 0 && (input.codeAppliesTo === "both" || input.codeAppliesTo === billing);
    const step = yearly ? 12 : 1;

    const payments = [];
    for (let i = 0; i < count; i++) {
      const discount = codeApplies && i < input.codePayments ? Math.round(price * input.codePercent / 100) : 0;
      const net = price - discount;
      const tax = Math.round(net * input.taxPercent / 100);
      payments.push({
        date: addMonths(input.startDate, trialMonths + i * step),
        net, discount, tax, total: net + tax
      });
    }

    const sum = (key) => payments.reduce((total, payment) => total + payment[key], 0);
    const total = sum("total");
    return {
      billing, trialMonths, payments, total,
      count,
      codeDiscount: sum("discount"),
      firstPaymentDate: addMonths(input.startDate, trialMonths),
      averagePerMonth: input.periodMonths > 0 ? Math.round(total / input.periodMonths) : 0,
      // Months already paid for that fall after the period ends.
      monthsPaidAhead: count > 0 ? count * step - (input.periodMonths - trialMonths) : 0
    };
  }

  /** Returns a list of problems. An empty list means the input is usable. */
  function validate(input) {
    const problems = [];
    const number = (key, label, max, whole) => {
      const value = input[key];
      if (typeof value !== "number" || !Number.isFinite(value)) problems.push(label + " needs a number.");
      else if (value < 0) problems.push(label + " can't be below zero.");
      else if (value > max) problems.push(label + " can't be above " + max.toLocaleString("en-GB") + ".");
      else if (whole && !Number.isInteger(value)) problems.push(label + " needs a whole number.");
    };
    number("monthlyPrice", "Monthly price", LIMITS.price);
    number("annualPrice", "Yearly invoice", LIMITS.price);
    number("periodMonths", "Months to compare", LIMITS.months, true);
    number("standardTrial", "Standard trial", LIMITS.trial, true);
    number("longerTrial", "Longer trial", LIMITS.trial, true);
    number("codePercent", "Discount code", LIMITS.percent);
    number("codePayments", "Payments the code covers", LIMITS.months, true);
    number("taxPercent", "Tax", LIMITS.tax);
    if (input.periodMonths === 0) problems.push("Months to compare needs to be at least 1.");
    if (input.longerTrial < input.standardTrial) problems.push("The longer trial can't be shorter than the standard one.");
    if (!["monthly", "annual", "both"].includes(input.codeAppliesTo)) problems.push("Choose which billing the code applies to.");
    if (typeof input.startDate !== "string" || !isRealDate(input.startDate)) problems.push("Start date needs a real date.");
    return problems;
  }

  /** Runs the full comparison. */
  function calculate(input) {
    const errors = validate(input);
    if (errors.length) return { ok: false, errors };

    const monthlyStandard = scenario(input, "monthly", input.standardTrial);
    const monthlyLonger = scenario(input, "monthly", input.longerTrial);
    const annualStandard = scenario(input, "annual", input.standardTrial);
    const annualLonger = scenario(input, "annual", input.longerTrial);
    const monthly = toCents(input.monthlyPrice);
    const annual = toCents(input.annualPrice);

    return {
      ok: true,
      scenarios: { monthlyStandard, monthlyLonger, annualStandard, annualLonger },
      // A real discount: the same 12 months of paid use for less money. Before tax and codes.
      annualDiscount: monthly * 12 - annual,
      annualDiscountPercent: monthly > 0 ? (monthly * 12 - annual) / (monthly * 12) * 100 : 0,
      annualPerMonth: Math.round(annual / 12),
      breakEvenPayments: breakEvenPayments(monthly, annual),
      // Payments you never make, because more of the period is free. Monthly billing only.
      avoidedByLongerTrial: monthlyStandard.total - monthlyLonger.total,
      // Yearly billing: the invoice is the same size, it just arrives later.
      annualInvoiceDelayMonths: input.longerTrial - input.standardTrial
    };
  }

  /** Cheapest plan whose published limits cover the usage, or null if none does. */
  function suggestPlan(plans, usage) {
    const keys = ["orders", "reviewRequests", "extraAccounts", "extraUsers"];
    const valid = keys.every((key) => usage[key] === undefined || (Number.isFinite(usage[key]) && usage[key] >= 0));
    if (!valid) return undefined;
    return plans.slice().sort((a, b) => a.monthly - b.monthly)
      .find((plan) => keys.every((key) => (usage[key] || 0) <= plan[key])) || null;
  }

  const api = { calculate, validate, suggestPlan, monthlyPayments, annualPayments, breakEvenPayments, addMonths, toCents, LIMITS };
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
    return;
  }
  root.SavingsCalculator = api;

  // ---------- Page ----------

  const data = root.SELLERBOARD_PRICING;
  const $ = (id) => document.getElementById(id);
  const form = $("calculator");
  if (!form || !data) return;

  const money = (cents) => new Intl.NumberFormat("en-US", {
    style: "currency", currency: data.currency, minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2
  }).format(cents / 100);
  const longDate = (iso) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
    .format(new Date(iso + "T00:00:00Z"));
  const plural = (n, word) => n + " " + word + (n === 1 ? "" : "s");
  const numberFrom = (id) => ($(id).value.trim() === "" ? NaN : Number($(id).value));
  const set = (id, text) => { $(id).textContent = text; };

  function today() {
    const now = new Date();
    return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join("-");
  }

  function selectedPlan() {
    return data.plans.find((plan) => plan.id === $("plan").value);
  }

  function fillPrices() {
    $("monthlyPrice").value = selectedPlan().monthly;
    $("annualPrice").value = selectedPlan().annual;
  }

  function resetForm() {
    form.reset();
    $("plan").value = data.plans[0].id;
    fillPrices();
    $("standardTrial").value = data.trials.standardMonths;
    $("longerTrial").value = data.trials.longerMonths;
    $("startDate").value = today();
  }

  function readInput() {
    return {
      monthlyPrice: numberFrom("monthlyPrice"),
      annualPrice: numberFrom("annualPrice"),
      periodMonths: numberFrom("periodMonths"),
      standardTrial: numberFrom("standardTrial"),
      longerTrial: numberFrom("longerTrial"),
      startDate: $("startDate").value,
      codePercent: numberFrom("codePercent"),
      codePayments: numberFrom("codePayments"),
      codeAppliesTo: $("codeAppliesTo").value,
      taxPercent: numberFrom("taxPercent")
    };
  }

  function showScenario(prefix, result) {
    set(prefix + "Trial", plural(result.trialMonths, "month") + " free");
    set(prefix + "Total", money(result.total));
    set(prefix + "Count", result.count === 0 ? "No payment in this period" : plural(result.count, "payment"));
    set(prefix + "First", longDate(result.firstPaymentDate));
    set(prefix + "Average", money(result.averagePerMonth));
    set(prefix + "Ahead", result.monthsPaidAhead > 0 ? plural(result.monthsPaidAhead, "month") : "None");
  }

  function showSchedule(scenarios) {
    const chosen = scenarios[$("schedulePick").value];
    const body = $("scheduleRows");
    body.textContent = "";
    for (const payment of chosen.payments) {
      const row = document.createElement("tr");
      for (const text of [longDate(payment.date), money(payment.net), money(payment.tax), money(payment.total)]) {
        const cell = document.createElement("td");
        cell.textContent = text;
        row.appendChild(cell);
      }
      body.appendChild(row);
    }
    $("scheduleTable").hidden = chosen.payments.length === 0;
    $("scheduleEmpty").hidden = chosen.payments.length > 0;
  }

  function showSavings(input, result) {
    const { monthlyStandard, monthlyLonger, annualStandard, annualLonger } = result.scenarios;

    if (result.annualDiscount > 0) {
      set("annualSaving", money(result.annualDiscount) + " a year");
      set("annualSavingNote", "A real discount of " + result.annualDiscountPercent.toFixed(1) + "% before tax. Yearly billing costs less from your " +
        result.breakEvenPayments + ordinal(result.breakEvenPayments) + " monthly payment.");
    } else {
      set("annualSaving", "None");
      set("annualSavingNote", "At these prices, twelve monthly payments cost the same as a yearly invoice, or less.");
    }

    set("avoidedSaving", money(result.avoidedByLongerTrial));
    set("avoidedNote", result.avoidedByLongerTrial > 0
      ? "Payments you don't make on monthly billing, because more of your " + plural(input.periodMonths, "month") + " is free."
      : "The longer trial doesn't remove a monthly payment from this period.");

    set("delaySaving", result.annualInvoiceDelayMonths > 0 ? plural(result.annualInvoiceDelayMonths, "month") + " later" : "No change");
    set("delayNote", "On yearly billing the first invoice moves from " + longDate(annualStandard.firstPaymentDate) + " to " +
      longDate(annualLonger.firstPaymentDate) + ". It's still " + money(toCents(input.annualPrice)) + " before tax and any code, so this isn't a discount.");

    const best = Math.max(monthlyLonger.codeDiscount, annualLonger.codeDiscount);
    $("codeResult").hidden = input.codePercent === 0;
    set("codeSaving", best === 0 ? money(0) : [
      monthlyLonger.codeDiscount ? money(monthlyLonger.codeDiscount) + " on monthly" : "",
      annualLonger.codeDiscount ? money(annualLonger.codeDiscount) + " on yearly" : ""
    ].filter(Boolean).join(", "));
    set("codeNote", "What a " + input.codePercent + "% code would take off in this period with the longer trial, before tax. Only count it if you see it at checkout.");

    const gap = monthlyLonger.total - annualLonger.total;
    const ahead = annualLonger.monthsPaidAhead;
    const aheadText = ahead > 0 ? " The yearly invoice also covers " + plural(ahead, "month") + " after this period." : "";
    let summary;
    if (gap > 0) summary = "Over " + plural(input.periodMonths, "month") + " with the longer trial, yearly billing costs " + money(gap) + " less than monthly." + aheadText;
    else if (gap < 0) summary = "Over " + plural(input.periodMonths, "month") + " with the longer trial, monthly billing costs " + money(-gap) + " less than yearly." + aheadText;
    else summary = "Over " + plural(input.periodMonths, "month") + " with the longer trial, both ways of paying cost the same." + aheadText;
    set("summary", summary);
  }

  function ordinal(n) {
    if (n % 100 >= 11 && n % 100 <= 13) return "th";
    return { 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th";
  }

  function update() {
    const input = readInput();
    const result = calculate(input);
    const list = $("errorList");
    list.textContent = "";
    $("errors").hidden = result.ok;
    $("results").hidden = !result.ok;
    if (!result.ok) {
      for (const message of result.errors) {
        const item = document.createElement("li");
        item.textContent = message;
        list.appendChild(item);
      }
      return;
    }
    showScenario("ms", result.scenarios.monthlyStandard);
    showScenario("ml", result.scenarios.monthlyLonger);
    showScenario("as", result.scenarios.annualStandard);
    showScenario("al", result.scenarios.annualLonger);
    showSavings(input, result);
    showSchedule(result.scenarios);
  }

  function updateSuggestion() {
    const usage = {};
    for (const key of ["orders", "reviewRequests", "extraAccounts", "extraUsers"]) usage[key] = numberFrom("use-" + key);
    const plan = suggestPlan(data.plans, usage);
    const button = $("usePlan");
    button.hidden = !plan;
    if (plan === undefined) set("suggestion", "Enter zero or more in each box.");
    else if (plan === null) set("suggestion", "Your usage is above the published Enterprise limits. Ask sellerboard for a quote.");
    else {
      set("suggestion", plan.name + " is the cheapest plan that covers this, at " + money(toCents(plan.monthly)) + " a month or " + money(toCents(plan.annual)) + " a year.");
      button.dataset.plan = plan.id;
      button.textContent = "Use " + plan.name + " in the calculator";
    }
  }

  for (const plan of data.plans) {
    const option = document.createElement("option");
    option.value = plan.id;
    option.textContent = plan.name;
    $("plan").appendChild(option);
  }
  set("checkedOn", longDate(data.checkedOn));

  $("plan").addEventListener("change", fillPrices);
  form.addEventListener("input", update);
  form.addEventListener("change", update);
  form.addEventListener("submit", (event) => event.preventDefault());
  $("startAgain").addEventListener("click", () => { resetForm(); update(); });
  $("schedulePick").addEventListener("change", update);
  $("usage").addEventListener("input", updateSuggestion);
  $("usage").addEventListener("submit", (event) => event.preventDefault());
  $("usePlan").addEventListener("click", (event) => {
    $("plan").value = event.currentTarget.dataset.plan;
    fillPrices();
    update();
    $("plan").focus();
  });

  resetForm();
  update();
  updateSuggestion();
})(typeof globalThis !== "undefined" ? globalThis : this);
