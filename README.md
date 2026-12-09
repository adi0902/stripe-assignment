# Stripe Press: book checkout with Stripe

A small Node.js (Express) shop where a customer picks a book, pays with Stripe Elements, and sees a confirmation with the amount charged and the Stripe PaymentIntent ID (`pi_...`). Orders are fulfilled from a verified `payment_intent.succeeded` webhook, not from the browser redirect. The app uses Bootstrap for styling and has no database, so the three books are a hardcoded catalogue in `catalog.js`.

The sections below cover: [how to run it](#1-build-configure-and-run), [how it works](#2-how-the-solution-works), [my approach and challenges](#3-approach-docs-used-and-challenges), and [how I would extend it](#4-how-i-would-extend-this-for-a-production-application).

## 1. Build, configure and run

Requirements: Node.js (developed on v26; a current LTS release should also work), npm, and a free Stripe account (test mode only).

**Quick start**

1. Install dependencies and create your env file:
   ```
   git clone https://github.com/mattmitchell6/sa-takehome-project-node.git && cd sa-takehome-project-node
   npm install
   cp sample.env .env
   ```
2. Edit `.env` with your **test mode** keys from the [Stripe Dashboard](https://dashboard.stripe.com/test/apikeys):
   ```
   STRIPE_SECRET_KEY=sk_test_...
   STRIPE_PUBLISHABLE_KEY=pk_test_...
   STRIPE_WEBHOOK_SECRET=whsec_...      # from step 3
   ```
3. Install the [Stripe CLI](https://docs.stripe.com/stripe-cli) and start forwarding events to the webhook (leave this running in its own terminal):
   ```
   stripe login
   stripe listen --events payment_intent.succeeded --forward-to localhost:3001/webhook
   ```
   It prints `Ready! Your webhook signing secret is whsec_...`. Copy that value into `STRIPE_WEBHOOK_SECRET` in `.env`.
4. Start the app in another terminal:
   ```
   npm run dev             # auto-restarts on file changes
   # or: npm start         # plain node, no auto-restart
   ```
   You should see `Getting served on port 3000` and `Webhook listener on port 3001`. If you see a warning that `STRIPE_WEBHOOK_SECRET` is not set, check step 2.
5. Open [http://localhost:3000](http://localhost:3000), pick a book and pay with a test card.

**Test cards** (any future expiry, any CVC, any postcode): `4242 4242 4242 4242` succeeds, `4000 0025 0000 3155` triggers 3D Secure authentication, and `4000 0000 0000 9995` is declined.

**Notes**

- The app serves pages on port 3000 and the webhook listener on port 3001 (override with `PORT` and `WEBHOOK_PORT`).
- `npm run dev` uses [nodemon](https://nodemon.io/) (config in `nodemon.json`) to restart the server when a `.js`, `.hbs` or `.json` file, or `.env`, changes. Refresh the browser to see changes. A restart clears the in-memory order store.
- Without a valid `STRIPE_WEBHOOK_SECRET` the app still takes payments, but webhooks are rejected and orders are never fulfilled.
- `.env` is git-ignored. Never commit the secret key.
- Do not use `stripe trigger payment_intent.succeeded` as the main check. It works for connectivity, but the PaymentIntent it creates has none of our book details. A real checkout is the best test.

### Testing the webhook

1. **Real purchase (best check).** With the app and `stripe listen` running, pay with `4242 4242 4242 4242`. The `stripe listen` terminal should show `[200] POST http://localhost:3001/webhook`, and the app log should show `Order fulfilled`.
2. **Forged request.** `curl -i -XPOST localhost:3001/webhook -d '{}'` should return `400` (invalid signature).
3. **Duplicate delivery.** Stripe may send the same event more than once. `npm run replay-webhook` sends the same signed event twice (or `npm run replay-webhook 5` for five times) using the secret in `.env`. The app log should show one `Order fulfilled` followed by `Duplicate webhook delivery ignored`.

## 2. How the solution works

**User flow**

1. `GET /` lists three books. Each links to `/checkout?item=<id>`.
2. `GET /checkout` looks the item up in a server-side catalogue and renders the page with the Stripe publishable key.
3. On load, the page calls `POST /create-payment-intent` with the item id and a fresh per-attempt idempotency key. The server looks up the price, creates a PaymentIntent (passing the key to Stripe as the `Idempotency-Key` header) and returns its `client_secret`.
4. The browser mounts a Stripe **Payment Element** using that client secret. On submit it calls `stripe.confirmPayment()`, passing the customer's email as `receipt_email` and a `return_url`.
5. Stripe processes the payment (handling any 3D Secure step) and redirects the browser to `/success?payment_intent=pi_...`. If the card is declined there is no redirect: the error appears under the form and the customer can try again.
6. `GET /success` re-fetches the PaymentIntent from Stripe, checks `status === 'succeeded'`, and shows the book, the total charged and the PaymentIntent ID. If the webhook has not yet recorded the order, it adds a short "your order is being finalised" note. If the payment is still `processing` or did not succeed, it shows a message instead of a confirmation. **This page is display only and never fulfils an order.**
7. Separately, Stripe sends a `payment_intent.succeeded` event to `POST /webhook` on the webhook port (3001). The server verifies the signature and then fulfils the order. **The webhook is the single source of truth for fulfilment**, so it still works if the customer closes the tab or loses their connection before step 5.

**Webhook responses.** `400` for a missing or invalid signature (nothing is processed); `200` for a valid event, including duplicates and event types the app ignores. Stripe treats any 2xx as delivered and retries anything else, so the endpoint only returns 2xx once an event is handled or deliberately ignored.

If Stripe.js fails to load, or the browser cannot reach the server, the checkout page shows a message and the Pay button stays disabled until the card form is ready.

**Stripe APIs used**

- [PaymentIntents API](https://docs.stripe.com/api/payment_intents): `create` (server, with an idempotency key) and `retrieve` (server), with `automatic_payment_methods` enabled so the methods shown are controlled from the Dashboard.
- [Webhooks](https://docs.stripe.com/webhooks): `stripe.webhooks.constructEvent` to verify the `Stripe-Signature` header, handling `payment_intent.succeeded`.
- [Idempotent requests](https://docs.stripe.com/api/idempotent_requests): the `Idempotency-Key` header on PaymentIntent creation.
- [Stripe.js / Payment Element](https://docs.stripe.com/payments/payment-element): `Stripe()`, `elements({ clientSecret })`, `elements.create('payment')` and `stripe.confirmPayment()` (client).

**Architecture**

| Piece | Responsibility |
| --- | --- |
| `app.js` | Express setup and the home route. Starts the main server (port 3000) and the webhook server (port 3001). No Stripe code. |
| `webhookServer.js` | Small dedicated Express app for the webhook. Runs in the same process so it shares the order store. |
| `catalog.js` | The hardcoded books and prices (in cents). No Stripe code. |
| `routes/payments.js` | The `/checkout`, `/create-payment-intent` and `/success` routes. Validates input, builds the idempotency key and calls the Stripe service. |
| `routes/webhook.js` | `POST /webhook`. Verifies the signature, then fulfils the order on `payment_intent.succeeded`. |
| `services/orders.js` | Order store and fulfilment logic, idempotent per PaymentIntent. In-memory stand-in for a database. No Stripe API calls. |
| `services/stripeService.js` | **All server-side Stripe code.** Holds the secret key and wraps `paymentIntents.create` (with idempotency key), `paymentIntents.retrieve` and webhook signature verification. |
| `public/js/stripe-checkout.js` | **All browser-side Stripe code.** Uses the publishable key and client secret to mount the Payment Element and confirm the payment. |
| `views/checkout.hbs` | Payment form. Passes the publishable key and item id to the browser through `data-*` attributes. |
| `views/success.hbs` | Confirmation page. Renders only data the server fetched from Stripe. |
| `public/js/custom.js` | Converts cents to dollars for display. |
| `scripts/replay-webhook.js` | Test helper that sends the same signed event several times to show duplicate handling. |

Stripe code is deliberately kept in `services/stripeService.js` (server) and `public/js/stripe-checkout.js` (browser), so you can read the whole integration in two short files. See also [AGENT.md](AGENT.md) for a file-by-file guide aimed at contributors and AI coding agents.

Design decisions worth noting:

- **Price is server-authoritative.** The client sends an item id, never an amount, so a customer cannot change what they are charged.
- **The webhook fulfils orders, the redirect does not.** Fulfilment runs only from a signature-verified `payment_intent.succeeded` event. The success page is display only, so a dropped connection or closed tab cannot cause a paid order to go unfulfilled, and visiting `/success` cannot fulfil an unpaid one.
- **Webhook signatures are verified against the raw body.** The webhook runs on its own Express app (port 3001) with no JSON body parser and uses `express.raw()`, because re-serialised JSON would not match the signature. Missing or invalid signatures get a 400 and no work is done.
- **Fulfilment is idempotent.** Stripe may deliver the same event more than once, so `fulfilOrder` does nothing if the PaymentIntent has already been fulfilled.
- **Idempotency keys on create.** The browser generates one UUID per checkout attempt and the server passes it (scoped to the item) as the `Idempotency-Key`. A retried or double-submitted request returns the original PaymentIntent rather than creating a second one. Reloading the page is a new attempt and creates a new PaymentIntent.
- **The success page does not trust the URL.** It only reads the `pi_` ID from the query string, then retrieves the PaymentIntent from Stripe and checks its status before showing a result.
- **No database.** As per the brief, the catalogue is a hardcoded object.

## 3. Approach, docs used and challenges

**Approach.** I started with the shape of the flow (create the intent on the server, confirm on the client, verify on the server) and worked out which key belongs where: the secret key stays server-side, the publishable key is passed to the page. I then built the server route, wired up the Payment Element, and finally the confirmation page. I tested the routes, input validation and webhook handling (missing, invalid, valid and duplicate signed events) locally, then ran purchases in the browser with Stripe's test cards.

**Docs used**

- Stripe: [Accept a payment](https://docs.stripe.com/payments/accept-a-payment) (Payment Element and PaymentIntents)
- Stripe: [PaymentIntents API reference](https://docs.stripe.com/api/payment_intents)
- Stripe: [Testing](https://docs.stripe.com/testing) for test card numbers
- Stripe: [API keys](https://docs.stripe.com/keys) for secret versus publishable key usage
- stripe-node README for the library setup

**Challenges**

- The scaffold pins `stripe` v8, which is old. I kept it to avoid changing the dependency set, and `automatic_payment_methods` and `paymentIntents.retrieve` work on it. A newer SDK would be worth moving to.
- The page is server-rendered Handlebars with no front-end build step, so the Stripe.js code lives in its own static file (`public/js/stripe-checkout.js`), and the publishable key and item id are passed to it through `data-*` attributes in the template.
- Signature verification needs the exact bytes Stripe sent. With `express.json()` mounted globally, the body is already parsed by the time it reaches the webhook, so the webhook gets its own Express app with `express.raw()`. It runs in the same process on a separate port, which keeps the in-memory order store shared.
- With no database, order state is an in-memory map. It demonstrates the idempotent fulfilment pattern but is lost on restart.
- Testing webhooks locally needs the Stripe CLI to forward events. I also tested the verification path by signing payloads with `stripe.webhooks.generateTestHeaderString` and checking that missing, invalid, valid and duplicate deliveries behave correctly.
- Deciding where the confirmation data should come from. Reading amount and ID from the redirect URL would be simple but spoofable, so the success route fetches them from Stripe instead.
- Redirect-based payment methods mean the success page can load while a payment is still `processing`, so it handles non-`succeeded` states with a clear message instead of a false confirmation.

## 4. How I would extend this for a production application

- **More webhook coverage.** Handle `payment_intent.payment_failed`, `charge.refunded` and `charge.dispute.created`, deduplicate on `event.id` as well, and process events from a queue so the endpoint always responds quickly.
- **Persistence.** Replace the in-memory order store with a database, with a unique constraint on the PaymentIntent ID. Create an order before the PaymentIntent, link them via metadata, and reuse the PaymentIntent on page refresh (keyed by order ID) rather than creating a new one each load.
- **Server-derived idempotency keys.** Derive the key from the order ID instead of a browser-generated UUID, and add keys to any other write calls such as refunds.
- **Customers and receipts.** Create Stripe Customers, collect billing and shipping details, enable Stripe-hosted receipts, and support saved payment methods.
- **Products and pricing.** Move the catalogue into Stripe Products and Prices (or a database), add quantities and a cart, and use Stripe Tax for tax calculation.
- **Refunds and disputes.** An admin view for refunds and handling of `charge.dispute.created`.
- **Security and operations.** Rate limiting and CSRF protection on the API route, a Content Security Policy that allows only Stripe's domains, structured logging with request IDs, secrets in a secrets manager rather than `.env`, and HTTPS everywhere.
- **Quality.** Automated tests (unit tests with a mocked Stripe client, end-to-end tests using Stripe test cards), CI, and an up-to-date `stripe` SDK with a pinned API version.
- **UX.** Clearer loading and error states, a styled confirmation or emailed receipt, and localisation of currency and payment methods.
