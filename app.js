const express = require('express');
const path = require('path');
const exphbs = require('express-handlebars');
require('dotenv').config();
const paymentRoutes = require('./routes/payments');
const webhookServer = require('./webhookServer');

var app = express();

// view engine setup (Handlebars)
app.engine('hbs', exphbs({
  defaultLayout: 'main',
  extname: '.hbs'
}));
app.set('view engine', 'hbs');
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.urlencoded({ extended: true }))
app.use(express.json({}));

/**
 * Home route
 */
app.get('/', function(req, res) {
  res.render('index');
});

/**
 * Payment routes (checkout, create-payment-intent, success). All Stripe code
 * lives in routes/payments.js and services/stripeService.js.
 */
app.use('/', paymentRoutes);

/**
 * Start server
 */
if (!process.env.STRIPE_WEBHOOK_SECRET) {
  console.warn('Warning: STRIPE_WEBHOOK_SECRET is not set. Webhooks will be rejected and orders will not be fulfilled.');
}

const APP_PORT = process.env.PORT || 3000;
const WEBHOOK_PORT = process.env.WEBHOOK_PORT || 3001;

// Main app: pages and the PaymentIntent API
app.listen(APP_PORT, () => {
  console.log('Getting served on port ' + APP_PORT);
});

// Webhook server: receives events from Stripe at /webhook
webhookServer.listen(WEBHOOK_PORT, () => {
  console.log('Webhook listener on port ' + WEBHOOK_PORT + ' (POST /webhook)');
});
