/**
 * Stripe checkout (browser-side).
 * Uses only the publishable key and the client secret returned by our server.
 * Config is read from data-* attributes on #payment-form (set in checkout.hbs).
 */
$(document).ready(async function() {
  var form = document.getElementById('payment-form');
  if (!form) return;

  var button = document.getElementById('submit');
  var message = document.getElementById('payment-message');
  if (typeof Stripe === 'undefined') {
    // Stripe.js failed to load (for example, no internet access)
    message.textContent = 'Could not load Stripe. Check your connection and refresh the page.';
    return;
  }
  var stripe = Stripe(form.dataset.publishableKey);

  // 1. Ask our server to create a PaymentIntent (price is decided server-side).
  // The idempotency key is unique per checkout attempt; the server passes it to
  // Stripe so a retried request cannot create a second PaymentIntent.
  var res, data;
  try {
    res = await fetch('/create-payment-intent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        item: form.dataset.itemId,
        idempotencyKey: crypto.randomUUID()
      })
    });
    data = await res.json();
  } catch (err) {
    message.textContent = 'Could not reach the server. Check your connection and refresh the page.';
    return;
  }
  if (!res.ok) {
    message.textContent = data.error || 'Something went wrong.';
    return;
  }

  // 2. Mount the Payment Element using the client secret
  var elements = stripe.elements({ clientSecret: data.clientSecret });
  var paymentElement = elements.create('payment');
  paymentElement.mount('#payment-element');
  paymentElement.on('ready', function() { button.disabled = false; });

  // 3. Confirm the payment on submit
  form.addEventListener('submit', async function(e) {
    e.preventDefault();
    button.disabled = true;
    message.textContent = '';

    var email = document.getElementById('email').value;
    var result = await stripe.confirmPayment({
      elements: elements,
      confirmParams: {
        return_url: window.location.origin + '/success',
        receipt_email: email || undefined
      }
    });

    // Only reached on error; on success the browser is redirected to return_url
    message.textContent = result.error.message;
    button.disabled = false;
  });
});
