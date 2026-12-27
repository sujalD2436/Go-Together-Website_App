const escapeHtml = (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

async function sendOtpEmail(to, code) {
  if (!process.env.BREVO_API_KEY) {
    if (process.env.NODE_ENV === 'production') throw new Error('Email not configured');
    console.log(`[DEV] OTP for ${to}: ${code}`);
    return;
  }

  const name = to.split('@')[0];
  const html = `
  <div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;padding:24px;color:#172b25">
    <p style="font-size:22px;font-weight:bold;color:#155c4b">
      <span style="background:#efb45f;border-radius:8px;padding:4px 12px;font-style:italic">g</span> gotogether
    </p>
    <p>Your verification code is</p>
    <div style="background:#eef5f0;border-radius:12px;padding:18px;text-align:center;font-size:34px;font-weight:bold;letter-spacing:8px;user-select:all">${code}</div>
    <p>Hello <b>${escapeHtml(name)}</b>,</p>
    <p>Welcome to GoTogether! Use the code above to sign in. It expires in 10 minutes.</p>
    <p>Ride Happy! 🚗</p>
    <p style="font-size:12px;color:#777">Didn't request this? You can ignore this email. Never share this code with anyone.</p>
  </div>`;

  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': process.env.BREVO_API_KEY, 'content-type': 'application/json' },
    body: JSON.stringify({
      sender: { name: 'GoTogether', email: process.env.EMAIL_FROM },
      to: [{ email: to }],
      subject: `${code} is your GoTogether verification code`,
      htmlContent: html,
      textContent: `Your GoTogether verification code is ${code}\n\nHello ${name}, welcome to GoTogether! The code expires in 10 minutes. Ride Happy!`
    }),
    signal: AbortSignal.timeout(10000)
  });
  if (!res.ok) throw new Error(`Email failed: ${res.status} ${await res.text()}`);
}

module.exports = { sendOtpEmail };