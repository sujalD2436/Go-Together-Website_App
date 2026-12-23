const { Router } = require('express');
const rateLimit = require('express-rate-limit');
const crypto = require('node:crypto');
const { sendOtpEmail } = require('../adapters/emailAdapter');

const hash = (email, code) =>
  crypto.createHmac('sha256', process.env.JWT_SECRET).update(`${email}:${code}`).digest('hex');
const clean = (value) => String(value || '').trim().toLowerCase();

function createEmailOtpRouter(pool) {
  const router = Router();
  router.use(rateLimit({ windowMs: 15 * 60 * 1000, limit: 20 }));

  router.post('/request', async (req, res, next) => {
    try {
      const email = clean(req.body.email);
      if (!/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({ error: 'Invalid email' });

      const [recent] = await pool.execute(
        'SELECT 1 FROM email_otps WHERE email = ? AND sent_at > NOW() - INTERVAL 60 SECOND', [email]);
      if (recent.length) return res.status(429).json({ error: 'Wait a minute before retrying' });

      const code = String(crypto.randomInt(100000, 1000000));
      await pool.execute(
        `REPLACE INTO email_otps (email, code_hash, attempts, sent_at, expires_at)
         VALUES (?, ?, 0, NOW(), NOW() + INTERVAL 10 MINUTE)`, [email, hash(email, code)]);
      await sendOtpEmail(email, code);
      res.json({ sent: true });
    } catch (err) { next(err); }
  });

  router.post('/verify', async (req, res, next) => {
    try {
      const email = clean(req.body.email);
      const codeHash = hash(email, String(req.body.code || ''));

      // count the attempt first (max 5)
      const [tried] = await pool.execute(
        'UPDATE email_otps SET attempts = attempts + 1 WHERE email = ? AND attempts < 5 AND expires_at > NOW()', [email]);
      if (!tried.affectedRows) return res.status(400).json({ error: 'Code expired. Request a new one' });

      // deleting on match means a code works only once
      const [used] = await pool.execute(
        'DELETE FROM email_otps WHERE email = ? AND code_hash = ?', [email, codeHash]);
      if (!used.affectedRows) return res.status(400).json({ error: 'Wrong code' });

      res.json({ verified: true });
    } catch (err) { next(err); }
  });

  return router;
}

module.exports = { createEmailOtpRouter };