/**
 * Order store and fulfilment logic (no Stripe API calls here).
 *
 * In-memory stand-in for a database, so orders are lost on restart. In production
 * this would be a table with a UNIQUE constraint on payment_intent_id.
 * Fulfilment is triggered ONLY by the verified webhook, never by the success page.
 */
const orders = new Map(); // payment_intent_id -> order

/**
 * Fulfil an order for a succeeded PaymentIntent.
 * Idempotent: Stripe can deliver the same event more than once, so a second
 * call for the same PaymentIntent does nothing and returns false.
 */
function fulfilOrder(paymentIntent) {
  if (orders.has(paymentIntent.id)) {
    return false;
  }

  const order = {
    paymentIntentId: paymentIntent.id,
    item: paymentIntent.metadata.item,
    title: paymentIntent.metadata.title,
    amount: paymentIntent.amount,
    currency: paymentIntent.currency,
    fulfilledAt: new Date().toISOString()
  };
  orders.set(paymentIntent.id, order);

  // Real fulfilment goes here: send the book, email a receipt, update stock, etc.
  console.log('Order fulfilled:', order);
  return true;
}

function getOrder(paymentIntentId) {
  return orders.get(paymentIntentId);
}

module.exports = { fulfilOrder, getOrder };
