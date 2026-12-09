/**
 * Dedicated webhook server (default port 3001).
 * Runs in the same Node process as the main app (see app.js) so both share the
 * in-memory order store. Because it has no body parsers of its own, Stripe's raw
 * request body reaches the signature check untouched.
 */
const express = require('express');
const webhookRoutes = require('./routes/webhook');

const webhookApp = express();
webhookApp.use('/', webhookRoutes);

module.exports = webhookApp;
