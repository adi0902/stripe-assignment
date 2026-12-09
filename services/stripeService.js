/**
 * Stripe service (server-side).
 * The ONLY server file that talks to the Stripe API. It holds the secret key,
 * so it must never be imported by anything sent to the browser.
 */
const Stripe = require('stripe');

const stripe = Stripe(process.env.STRIPE_SECRET_KEY);

/**
 * Create a PaymentIntent. Stripe returns a client_secret which the browser
 * uses (with the publishable key) to collect and confirm the payment.
 * https://docs.stripe.com/api/payment_intents/create
 */
function createPaymentIntent({ amount, currency, description, metadata }, idempotencyKey) {
  return stripe.paymentIntents.create({
    amount,
    currency,
    description,
    metadata,
    // Payment methods shown are managed from the Stripe Dashboard
    automatic_payment_methods: { enabled: true }
  }, {
    // Sent as the Idempotency-Key header. If this request is retried (timeout,
    // double click), Stripe returns the original PaymentIntent instead of
    // creating a second one, so the customer cannot be double-charged.
    // https://docs.stripe.com/api/idempotent_requests
    idempotencyKey
  });
}

/**
 * Fetch a PaymentIntent from Stripe so we show what Stripe says happened,
 * rather than trusting values in the URL.
 * https://docs.stripe.com/api/payment_intents/retrieve
 */
function retrievePaymentIntent(id) {
  return stripe.paymentIntents.retrieve(id);
}

/**
 * Verify a webhook's signature and parse the event. Throws if the signature is
 * missing or invalid. rawBody must be the unparsed request body (Buffer).
 * https://docs.stripe.com/webhooks#verify-events
 */
function constructWebhookEvent(rawBody, signature) {
  return stripe.webhooks.constructEvent(rawBody, signature, process.env.STRIPE_WEBHOOK_SECRET);
}

module.exports = { createPaymentIntent, retrievePaymentIntent, constructWebhookEvent };
