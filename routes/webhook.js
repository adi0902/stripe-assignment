/**
 * Stripe webhook endpoint. This is the single source of truth for fulfilment.
 *
 * Stripe signs every event. We verify the signature against the RAW request body
 * (so this route must be mounted before express.json(); see app.js), then act on
 * payment_intent.succeeded. The browser redirect to /success is display only.
 */
const express = require('express');
const stripeService = require('../services/stripeService');
const orders = require('../services/orders');

const router = express.Router();

router.post('/webhook', express.raw({ type: 'application/json' }), function(req, res) {
  let event;
  try {
    event = stripeService.constructWebhookEvent(req.body, req.headers['stripe-signature']);
  } catch (err) {
    // Missing or invalid signature: reject without doing any work
    console.error('Webhook signature verification failed:', err.message);
    return res.status(400).send('Webhook Error: invalid signature');
  }

  if (event.type === 'payment_intent.succeeded') {
    const created = orders.fulfilOrder(event.data.object);
    if (!created) {
      console.log('Duplicate webhook delivery ignored:', event.id);
    }
  }
  // Other event types are acknowledged and ignored

  // Respond 2xx quickly so Stripe does not retry
  res.json({ received: true });
});

module.exports = router;
