async function sendOtpEmail(to, code) {
  if (!process.env.BREVO_API_KEY) {
    if (process.env.NODE_ENV === 'production') throw new Error('Email not configured');
    console.log(`[DEV] OTP for ${to}: ${code}`);
    return;
  }

  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': process.env.BREVO_API_KEY, 'content-type': 'application/json' },
    body: JSON.stringify({
      sender: { name: 'GoTogether', email: process.env.EMAIL_FROM },
      to: [{ email: to }],
      subject: 'Your GoTogether code',
      textContent: `Your code is ${code}. It expires in 10 minutes.`
    }),
    signal: AbortSignal.timeout(10000)
  });
  if (!res.ok) throw new Error(`Email failed: ${res.status}`);
}

module.exports = { sendOtpEmail };