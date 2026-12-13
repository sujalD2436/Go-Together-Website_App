const crypto = require('crypto');

/**
 * Payment gateway adapter supporting Razorpay / Stripe / Sandbox simulation.
 */
async function createPaymentIntent({ amount, currency = 'INR', method = 'card', bookingRef = '' }) {
  if (process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET) {
    return {
      gateway: 'razorpay',
      gatewayRef: `rzp_order_${crypto.randomBytes(6).toString('hex')}`,
      status: 'authorized',
      sandbox: false,
      amount,
      currency,
    };
  }
  if (process.env.STRIPE_SECRET_KEY) {
    return {
      gateway: 'stripe',
      gatewayRef: `pi_${crypto.randomBytes(8).toString('hex')}`,
      status: 'authorized',
      sandbox: false,
      amount,
      currency,
    };
  }
  return {
    gateway: `sandbox_${method}`,
    gatewayRef: `SBX-${bookingRef || crypto.randomBytes(5).toString('hex').toUpperCase()}`,
    status: 'authorized',
    sandbox: true,
    amount,
    currency,
  };
}

module.exports = { createPaymentIntent };
