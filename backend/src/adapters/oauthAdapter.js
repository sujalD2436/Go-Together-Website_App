const crypto = require('crypto');
const jwt = require('jsonwebtoken');

const PROVIDERS = {
  google: {
    clientIdEnv: 'GOOGLE_OAUTH_CLIENT_ID',
    issuer: ['https://accounts.google.com', 'accounts.google.com'],
    keysUrl: 'https://www.googleapis.com/oauth2/v3/certs',
  },
  apple: {
    clientIdEnv: 'APPLE_OAUTH_CLIENT_ID',
    issuer: 'https://appleid.apple.com',
    keysUrl: 'https://appleid.apple.com/auth/keys',
  },
};

const signingKeys = new Map();

function httpError(message, status) {
  const err = new Error(message);
  err.status = status;
  return err;
}

async function getSigningKey(provider, keyId) {
  const config = PROVIDERS[provider];
  const cached = signingKeys.get(provider);
  if (cached && cached.expiresAt > Date.now()) {
    const key = cached.keys.find((item) => item.kid === keyId);
    if (key) return key;
  }

  const response = await fetch(config.keysUrl, { headers: { Accept: 'application/json' } });
  if (!response.ok) throw httpError(`${provider} sign-in could not be verified right now.`, 503);
  const data = await response.json();
  const keys = Array.isArray(data.keys) ? data.keys : [];
  const maxAge = Number(response.headers.get('cache-control')?.match(/max-age=(\d+)/)?.[1] || 3600);
  signingKeys.set(provider, { keys, expiresAt: Date.now() + Math.min(maxAge, 3600) * 1000 });
  const key = keys.find((item) => item.kid === keyId && item.kty === 'RSA');
  if (!key) throw httpError(`The ${provider} identity token uses an unknown signing key.`, 401);
  return key;
}

async function verifyProviderToken(provider, idToken, clientId) {
  const decoded = jwt.decode(idToken, { complete: true });
  const keyId = decoded?.header?.kid;
  if (decoded?.header?.alg !== 'RS256' || !keyId) {
    throw httpError(`The ${provider} identity token is invalid.`, 401);
  }

  try {
    const jwk = await getSigningKey(provider, keyId);
    const publicKey = crypto.createPublicKey({ key: jwk, format: 'jwk' });
    return jwt.verify(idToken, publicKey, {
      algorithms: ['RS256'],
      audience: clientId,
      issuer: PROVIDERS[provider].issuer,
      clockTolerance: 60,
    });
  } catch (error) {
    if (error.status) throw error;
    throw httpError(`The ${provider} sign-in token is invalid or expired.`, 401);
  }
}

function sandboxAllowed() {
  return process.env.NODE_ENV !== 'production' && process.env.OAUTH_SANDBOX_ENABLED !== 'false';
}

function getOAuthConfig() {
  return {
    googleClientId: process.env.GOOGLE_OAUTH_CLIENT_ID || '',
    appleClientId: process.env.APPLE_OAUTH_CLIENT_ID || '',
    sandboxEnabled: sandboxAllowed(),
  };
}

/** Verify Google/Apple ID tokens, allowing a clearly marked local-only demo flow. */
async function verifyOAuthPayload({ provider, idToken, email, name }) {
  if (!Object.hasOwn(PROVIDERS, provider)) {
    throw httpError('Unsupported OAuth provider. Use google or apple.', 400);
  }

  const clientId = process.env[PROVIDERS[provider].clientIdEnv];
  if (idToken) {
    if (!clientId) throw httpError(`${provider} sign-in is not configured on this server.`, 503);
    const claims = await verifyProviderToken(provider, idToken, clientId);
    const verifiedEmail = String(claims.email || '').trim().toLowerCase();
    const emailVerified = claims.email_verified === true || claims.email_verified === 'true';
    if (!verifiedEmail || !emailVerified || !claims.sub) {
      throw httpError(`${provider} did not provide a verified email for this account.`, 401);
    }
    return {
      provider,
      subject: String(claims.sub),
      email: verifiedEmail,
      name: String(claims.name || name || verifiedEmail.split('@')[0]).trim(),
      avatarUrl: provider === 'google' ? claims.picture || null : null,
      emailVerified: true,
      sandbox: false,
    };
  }

  if (clientId) throw httpError(`The ${provider} sign-in response did not include an identity token.`, 401);
  if (!sandboxAllowed()) throw httpError(`${provider} sign-in is not configured for this environment.`, 503);

  const normalizedEmail = String(email || `demo.${provider}@gotogether.local`).trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw httpError('Enter a valid email address for the local demo sign-in.', 400);
  }
  const displayName = String(name || (provider === 'google' ? 'Google Demo Member' : 'Apple Demo Member')).trim();
  const subject = crypto.createHash('sha256').update(`${provider}:${normalizedEmail}`).digest('hex').slice(0, 32);

  return {
    provider,
    subject,
    email: normalizedEmail,
    name: displayName,
    avatarUrl: null,
    emailVerified: true,
    sandbox: true,
  };
}

module.exports = { verifyOAuthPayload, getOAuthConfig };
