# Stripe Press: book checkout

This is a small Node.js shop. You pick a book, pay with Stripe Elements, and get a confirmation showing the amount charged and the PaymentIntent ID (`pi_...`). There are three books at $23, $25 and $28, all charged in USD. I started from the supplied Express boilerplate, so the books are still hardcoded and there is no database.

## 1. How to run it

You need Node.js 18 or newer, npm and a free Stripe account. Everything runs in test mode, so no real money moves.

1. Clone the repo and install the dependencies:

   ```
   git clone https://github.com/adi0902/stripe-assignment.git
   cd stripe-assignment
   npm install
   cp sample.env .env
   ```

2. Open `.env` and add your test keys. Leave the webhook secret for now. It comes from the next step.

   ```
   STRIPE_SECRET_KEY=sk_test_...
   STRIPE_PUBLISHABLE_KEY=pk_test_...
   STRIPE_WEBHOOK_SECRET=whsec_...
   ```

   You can find the first two in the [Stripe Dashboard](https://dashboard.stripe.com/test/apikeys). Switch to test mode, then go to Developers and API keys. Click Reveal to see the secret key.

3. Install the [Stripe CLI](https://docs.stripe.com/stripe-cli). It forwards Stripe's events to your machine. Run this in its own terminal and leave it running:

   ```
   stripe login
   stripe listen --events payment_intent.succeeded --forward-to localhost:3001/webhook
   ```

   It prints a `whsec_...` value. Paste that into `STRIPE_WEBHOOK_SECRET` in `.env`.

4. Start the app in a second terminal:

   ```
   npm run dev
   ```

5. Open [http://localhost:3000](http://localhost:3000) and buy a book. Use the test card `4242 4242 4242 4242` with any future expiry and any CVC. The card `4000 0025 0000 3155` triggers a 3D Secure check. The card `4000 0000 0000 9995` is declined.

**About the keys**

- The publishable key (`pk_test_...`) is safe to use in the browser. The checkout page uses it to load Stripe.js and show the card form. On its own it cannot move money or read data.
- The secret key (`sk_test_...`) has full access to the account, so it only lives on the server. My server uses it to create and look up PaymentIntents. Never commit it or put it in front-end code. If it leaks, roll it from the same Dashboard page.
- The webhook secret (`whsec_...`) is not an API key. It lets my server check that a webhook really came from Stripe.
- Only use `_test_` keys here. Live keys do not belong in this project.

**Checking it worked.** After a purchase, the app terminal should print `Order fulfilled`. The `stripe listen` terminal should show a `200` for the webhook. You can also run `npm run replay-webhook`. It sends the same event twice, so you can see the duplicate being ignored.

**If something goes wrong**

- Every webhook returns 400 and `Order fulfilled` never appears. The `whsec_...` in `.env` does not match the `stripe listen` that is running. Copy it again.
- You see `stripe: command not found`. The CLI is not installed. On a Mac, run `brew install stripe/stripe-cli/stripe`.
- `stripe listen` complains about events. Newer versions need the `--events` flag, as in step 3.
- The Pay button stays disabled. Stripe.js probably did not load. Check your connection and refresh. The page shows a message under the form when this happens.

The app serves pages on port 3000 and listens for webhooks on port 3001. Orders are held in memory, so a restart clears them. `npm run dev` restarts whenever you save a file.

## 2. How it works

When you click Pay, the browser asks my server to start a payment. The server works out the price from its own list. The browser only says which book it wants. The server then creates a PaymentIntent with Stripe and sends back the `client_secret`.

The browser uses that secret to show Stripe's Payment Element. Card details go straight to Stripe and never touch my server. Stripe then redirects to the success page. That page asks Stripe for the PaymentIntent and shows the book, the total and the `pi_` ID.

```
Browser                    My server                     Stripe
   |                           |                            |
   | 1. choose a book          |                            |
   |-------------------------->|                            |
   |                           | 2. create PaymentIntent    |
   |                           |--------------------------->|
   |                           |<---- client_secret --------|
   |<----- client_secret ------|                            |
   |                           |                            |
   | 3. card details + confirm (straight to Stripe)         |
   |------------------------------------------------------->|
   |<----- redirect to /success ----------------------------|
   |                           |                            |
   | 4. open /success          | 5. retrieve PaymentIntent  |
   |-------------------------->|--------------------------->|
   |<---- confirmation --------|<---- status: succeeded ----|
   |                           |                            |
   |                           |<-- 6. webhook: payment_intent.succeeded
   |                           |    check signature, fulfil the order
```

Steps 4 and 5 only show the result. Step 6 is what actually fulfils the order. Stripe sends `payment_intent.succeeded` to my server, and the server checks the signature before doing anything.

This means a closed tab or a dropped connection cannot leave a paid order unfulfilled. It also means nobody can fulfil an order just by visiting `/success`. Stripe can send the same event more than once, so fulfilment skips any PaymentIntent it has already handled.

The Stripe APIs I used:

- PaymentIntents (`create` and `retrieve`)
- Stripe.js and the Payment Element (`confirmPayment`)
- Webhooks (`constructEvent` to verify signatures)
- Idempotency keys on the create call, so a retried request cannot create a second PaymentIntent

The app is a plain Express server. I kept the Stripe code in two files so it is easy to find. `services/stripeService.js` holds the server side and `public/js/stripe-checkout.js` holds the browser side. The routes are in `routes/` and the books are in `catalog.js`. `services/orders.js` is a small in-memory stand-in for a database.

The webhook runs as its own small Express app (`webhookServer.js`). Signature checks need the raw request body, and a JSON parser would break them.

## 3. Approach, docs and challenges

I read the brief as two problems. The first is taking a payment. The second is knowing for sure when it has succeeded.

For the first, I used a PaymentIntent with the Payment Element. It keeps the customer on my own page, and the card details go straight to Stripe. Checkout or a Payment Link would have been less work. But the brief asks for Elements, and I wanted to understand the full flow.

For the second, I did not want anything to depend on the customer's browser. Tabs get closed and connections drop. So the server decides the price, and the webhook decides when an order is fulfilled, not the success page. I built it in the order a customer would meet it: the create route, the Payment Element, the success page, then the webhook. I checked each step with `curl`, signed test events and real purchases with the test cards.

Docs I used:

- [Accept a payment](https://docs.stripe.com/payments/accept-a-payment)
- [PaymentIntents API reference](https://docs.stripe.com/api/payment_intents)
- [Webhooks](https://docs.stripe.com/webhooks)
- [Idempotent requests](https://docs.stripe.com/api/idempotent_requests)
- [Testing](https://docs.stripe.com/testing)
- [Stripe CLI](https://docs.stripe.com/stripe-cli)

Challenges:

- **Webhooks on localhost.** Stripe cannot reach `localhost`, so I used the CLI. It was not installed at first. Newer versions also will not run `stripe listen` without `--events`. I mixed up my ports for a while too.
- **No database.** Orders live in a `Map`, so they disappear on restart. Nodemon restarts the app on every save, which made this easy to trip over.

## 4. How I'd extend it

- Store orders in a real database, with a unique constraint on the PaymentIntent ID.
- Derive the idempotency key from an order ID. Right now the browser makes a new one on every page load, so a refresh creates a new PaymentIntent.
- Handle more events, such as failed payments, refunds and disputes. Deduplicate on the event ID. Move the heavy work to a queue so the endpoint replies quickly.
- Add Stripe Customers, saved cards, receipts and Stripe Tax.
- Move the catalogue into Stripe Products and Prices, and add a cart.
- Add automated tests, rate limiting and logging, and upgrade to a current `stripe` package.
