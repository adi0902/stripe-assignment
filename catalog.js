/**
 * Product catalogue (no Stripe code here).
 * Hardcoded to avoid using a database. Amounts are in cents.
 * The server is the only source of truth for price.
 */
const ITEMS = {
  '1': { title: "The Art of Doing Science and Engineering", amount: 2300 },
  '2': { title: "The Making of Prince of Persia: Journals 1985-1993", amount: 2500 },
  '3': { title: "Working in Public: The Making and Maintenance of Open Source", amount: 2800 }
};

module.exports = { ITEMS, CURRENCY: 'usd' };
