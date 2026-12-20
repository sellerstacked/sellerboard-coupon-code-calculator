/*
 * sellerboard plan prices and limits.
 *
 * This is the only file to edit when sellerboard changes its prices.
 * See MAINTENANCE.md. Prices are in US dollars, before any tax.
 *
 * monthly: price of one month on monthly billing
 * annual:  price of one yearly invoice (not the "per month" figure)
 */
(function (root) {
  "use strict";

  const data = {
    currency: "USD",
    checkedOn: "2026-12-20",
    source: "https://sellerboard.com/#pricing",
    trials: {
      standardMonths: 1,
      longerMonths: 2
    },
    plans: [
      { id: "standard", name: "Standard", monthly: 19, annual: 179, orders: 3000, reviewRequests: 150, extraAccounts: 4, extraUsers: 1 },
      { id: "professional", name: "Professional", monthly: 29, annual: 279, orders: 6000, reviewRequests: 6000, extraAccounts: 6, extraUsers: 2 },
      { id: "business", name: "Business", monthly: 39, annual: 369, orders: 15000, reviewRequests: 15000, extraAccounts: 8, extraUsers: 4 },
      { id: "enterprise", name: "Enterprise", monthly: 79, annual: 759, orders: 50000, reviewRequests: 30000, extraAccounts: 16, extraUsers: 4 }
    ]
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = data;
  } else {
    root.SELLERBOARD_PRICING = data;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
