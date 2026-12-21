import { $, api, notify, saveSession } from './state.js';

let authMode = 'login';

export function setAuthMode(mode) {
  authMode = mode;
  const isReg = mode === 'register';
  const isOtp = mode === 'otp';
  const isLogin = mode === 'login';

  $('loginTab').classList.toggle('active', isLogin);
  $('registerTab').classList.toggle('active', isReg);
  $('otpTab').classList.toggle('active', isOtp);

  $('nameWrap').classList.toggle('hidden', !isReg);
  $('roleWrap').classList.toggle('hidden', !isReg);
  $('emailWrap').classList.toggle('hidden', isOtp);
  $('passwordWrap').classList.toggle('hidden', isOtp);
  $('otpWrap').classList.toggle('hidden', !isOtp);

  const form = $('authForm');
  form.elements.email.required = !isOtp;
  form.elements.password.required = !isOtp;
  form.elements.password.autocomplete = isReg ? 'new-password' : 'current-password';

  if (isLogin) {
    $('authTitle').textContent = 'Good to see you.';
    $('authHint').textContent = 'Log in with your email and password.';
    $('authSubmit').innerHTML = 'Log in <span>→</span>';
  } else if (isReg) {
    $('authTitle').textContent = 'Let’s get going.';
    $('authHint').textContent = 'Create an account to book or publish shared rides.';
    $('authSubmit').innerHTML = 'Create my account <span>→</span>';
  } else {
    $('authTitle').textContent = 'Quick phone sign-in.';
    $('authHint').textContent = 'Enter your mobile number to receive a 6-digit OTP.';
    $('authSubmit').innerHTML = 'Verify OTP &amp; Continue <span>→</span>';
  }
}

export function initAuth({ onAuthenticated }) {
  $('loginTab').addEventListener('click', () => setAuthMode('login'));
  $('registerTab').addEventListener('click', () => setAuthMode('register'));
  $('otpTab').addEventListener('click', () => setAuthMode('otp'));

  $('requestOtpBtn').addEventListener('click', async () => {
    const phone = $('otpPhone').value.trim();
    if (!phone) {
      notify('Enter a valid phone number first.', 'error');
      return;
    }
    const btn = $('requestOtpBtn');
    btn.disabled = true;
    try {
      const res = await api('/auth/otp/request', {
        method: 'POST',
        body: JSON.stringify({ identifier: phone, channel: 'phone', purpose: 'login' }),
      });
      $('otpCodeWrap').classList.remove('hidden');
      if (res.devOtp) {
        $('otpCodeInput').value = res.devOtp;
        notify(`Sandbox OTP: ${res.devOtp} (auto-filled for testing)`, 'success');
      } else {
        notify(res.message || 'OTP sent to your phone.', 'success');
      }
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  });

  document.querySelectorAll('[data-oauth]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const provider = btn.getAttribute('data-oauth');
      const defaultEmail = `demo.${provider}@gotogether.local`;
      const email = window.prompt(`Continue with ${provider.toUpperCase()} (Sandbox)\nEnter email:`, defaultEmail);
      if (!email) return;
      const name = email.split('@')[0].replace(/[._]/g, ' ');
      try {
        const res = await api('/auth/oauth', {
          method: 'POST',
          body: JSON.stringify({ provider, email, name }),
        });
        saveSession(res.token, res.user);
        onAuthenticated(res.user);
        notify(`Signed in with ${provider.toUpperCase()} as ${res.user.name}`, 'success');
      } catch (err) {
        notify(err.message, 'error');
      }
    });
  });

  $('authForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    const btn = $('authSubmit');
    btn.disabled = true;

    try {
      let result;
      if (authMode === 'otp') {
        result = await api('/auth/otp/login', {
          method: 'POST',
          body: JSON.stringify({
            phone: values.phone,
            code: values.otpCode,
            name: values.otpName,
          }),
        });
      } else {
        const body = { email: values.email, password: values.password };
        if (authMode === 'register') {
          body.name = values.name;
          body.role = values.role;
        }
        result = await api(`/auth/${authMode === 'login' ? 'login' : 'register'}`, {
          method: 'POST',
          body: JSON.stringify(body),
        });
      }

      saveSession(result.token, result.user);
      form.reset();
      setAuthMode('login');
      onAuthenticated(result.user);
      notify(`Welcome, ${result.user.name}!`, 'success');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      btn.disabled = false;
      setAuthMode(authMode);
    }
  });

  setAuthMode('login');
}
