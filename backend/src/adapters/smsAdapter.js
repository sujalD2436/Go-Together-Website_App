/**
 * SMS / Email OTP delivery adapter.
 * Uses Twilio when TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_FROM_NUMBER are configured.
 * Falls back cleanly to local sandbox delivery so OTP flows can be verified end-to-end without paid keys.
 */
async function sendOtp({ identifier, channel, code, purpose }) {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_FROM_NUMBER;

  if (channel === 'phone' && sid && authToken && from) {
    const url = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`;
    const body = new URLSearchParams({
      To: identifier,
      From: from,
      Body: `Your GoTogether ${purpose} verification code is ${code}. Valid for 10 minutes.`,
    });
    const creds = Buffer.from(`${sid}:${authToken}`).toString('base64');
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${creds}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    });
    if (resp.ok) {
      return { delivered: true, sandbox: false };
    }
  }

  console.log(`[OTP-SANDBOX] ${channel.toUpperCase()} (${purpose}) -> ${identifier} | CODE: ${code}`);
  return {
    delivered: true,
    sandbox: true,
    debugCode: process.env.NODE_ENV !== 'production' ? code : undefined,
  };
}

module.exports = { sendOtp };
