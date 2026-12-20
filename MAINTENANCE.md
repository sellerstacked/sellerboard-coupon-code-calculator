# Updating the prices

Check sellerboard's prices once a month, and whenever someone reports a change.

1. Open https://sellerboard.com/#pricing and compare the **Pay monthly** and **Pay annually** tabs with `pricing-data.js`.
2. If a price or limit has changed, edit it in `pricing-data.js`. Use the full yearly invoice, not the "per month" figure.
3. Change `checkedOn` to today's date, even if nothing else changed.
4. Update the price table, the examples and the date in `README.md`.
5. Update the expected figures in `tests/calculator.test.js`. Work them out by hand, so the tests stay a separate check on the code.
6. Run `node --test tests/*.test.js`. One test compares the README table with `pricing-data.js` and fails if they don't match.
7. Open `index.html` and check that the plan, totals and "Prices checked on" date look right.
8. If the page looks different, replace `docs/calculator.png`.

## The free trial

Trial lengths are in `pricing-data.js` under `trials`. If sellerboard changes or ends the 2-month partner trial, update that number, the **sellerboard free trial** section of the README and the referral link's wording on the same day.

## Rules for changes

- Keep it working offline, with no outside files, tracking or stored data.
- Only add a discount code to the README if sellerboard publishes it or confirms it in writing.
- Never describe a later payment as a discount.
- Keep the affiliate disclosure above the referral link.
