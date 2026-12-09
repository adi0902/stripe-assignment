/**
 * Demo/test helper: sends the SAME signed payment_intent.succeeded event to the
 * webhook several times, to show that duplicate deliveries are handled safely.
 *
 * Usage: node scripts/replay-webhook.js [times]   (default 2)
 * Uses STRIPE_WEBHOOK_SECRET from .env and WEBHOOK_PORT (default 3001).
 * The app must be running with the same STRIPE_WEBHOOK_SECRET.
 */
require('dotenv').config();
const Stripe = require('stripe');

const times = parseInt(process.argv[2], 10) || 2;
const url = 'http://localhost:' + (process.env.WEBHOOK_PORT || 3001) + '/webhook';
const secret = process.env.STRIPE_WEBHOOK_SECRET;

if (!secret) {
  console.error('STRIPE_WEBHOOK_SECRET is not set (check .env).');
  process.exit(1);
}

// A fake event with a fixed id, so every delivery is "the same event"
const payload = JSON.stringify({
  id: 'evt_replay_demo',
  object: 'event',
  type: 'payment_intent.succeeded',
  data: { object: {
    id: 'pi_replay_demo',
    object: 'payment_intent',
    amount: 2500,
    currency: 'usd',
    metadata: { item: '2', title: 'Replay demo order' }
  } }
});

// Signing only needs the webhook secret, so no real API key is used
const signature = Stripe('sk_test_unused').webhooks.generateTestHeaderString({ payload, secret });

(async function() {
  for (let i = 1; i <= times; i++) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Stripe-Signature': signature },
      body: payload
    });
    console.log('Delivery ' + i + ': HTTP ' + res.status + ' ' + (await res.text()));
  }
  console.log('Now check the app log: one "Order fulfilled", then "Duplicate webhook delivery ignored".');
})();
