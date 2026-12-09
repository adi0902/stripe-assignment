/**
 * Payment routes: checkout page, PaymentIntent creation and success page.
 * Business logic lives here; all Stripe API calls go through services/stripeService.js.
 */
const express = require('express');
const { ITEMS, CURRENCY } = require('../catalog');
const stripeService = require('../services/stripeService');
const orders = require('../services/orders');

const router = express.Router();

/**
 * Checkout page. Passes the publishable key (safe for the browser) to the view.
 */
router.get('/checkout', function(req, res) {
  const item = ITEMS[req.query.item];

  if (!item) {
    // Error is rendered in the layout view
    return res.render('checkout', { error: "No item selected" });
  }

  res.render('checkout', {
    title: item.title,
    amount: item.amount,
    itemId: req.query.item,
    publishableKey: process.env.STRIPE_PUBLISHABLE_KEY
  });
});

/**
 * Create a PaymentIntent for the selected item and return its client secret.
 * The client sends only an item id; the amount is decided here.
 */
router.post('/create-payment-intent', async function(req, res) {
  const item = ITEMS[req.body.item];
  if (!item) {
    return res.status(400).json({ error: "Invalid item" });
  }

  // The browser generates one key per checkout attempt. We scope it to the item
  // so a reused key can never be replayed against a different amount.
  const attemptId = req.body.idempotencyKey;
  if (typeof attemptId !== 'string' || !/^[A-Za-z0-9-]{16,64}$/.test(attemptId)) {
    return res.status(400).json({ error: "Missing or invalid idempotency key" });
  }
  const idempotencyKey = 'checkout-' + req.body.item + '-' + attemptId;

  try {
    const paymentIntent = await stripeService.createPaymentIntent({
      amount: item.amount,
      currency: CURRENCY,
      description: item.title,
      metadata: { item: req.body.item, title: item.title }
    }, idempotencyKey);
    res.json({ clientSecret: paymentIntent.client_secret });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ error: "Unable to start payment" });
  }
});

/**
 * Success page. Stripe redirects here (return_url) with ?payment_intent=pi_...
 * We re-fetch the PaymentIntent and check its status before showing the result.
 * This page never fulfils an order; the webhook does.
 */
router.get('/success', async function(req, res) {
  const id = req.query.payment_intent;
  if (!id || !id.startsWith('pi_')) {
    return res.render('success', { error: "No payment found" });
  }

  try {
    const pi = await stripeService.retrievePaymentIntent(id);

    if (pi.status !== 'succeeded') {
      return res.render('success', {
        error: pi.status === 'processing'
          ? "Your payment is still processing. Please check back shortly."
          : "Payment was not completed (status: " + pi.status + ")."
      });
    }

    // Display only. Fulfilment is done by the webhook (routes/webhook.js); here we
    // just report whether it has been recorded yet.
    res.render('success', {
      paymentIntentId: pi.id,
      amount: pi.amount,
      title: pi.metadata.title,
      fulfilled: !!orders.getOrder(pi.id)
    });
  } catch (err) {
    console.error(err.message);
    res.render('success', { error: "Unable to retrieve payment details" });
  }
});

module.exports = router;
