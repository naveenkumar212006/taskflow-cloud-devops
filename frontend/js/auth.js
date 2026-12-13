(function () {
  const { apiFetch, setSession, showToast, redirectIfAuthenticated } = window.TaskFlowApp;

  if (redirectIfAuthenticated()) return;

  const alertBox = document.getElementById('authAlert');

  function showAlert(message, type = 'error') {
    if (!alertBox) return;
    alertBox.textContent = message;
    alertBox.className = `alert ${type === 'success' ? 'alert-success' : 'alert-error'}`;
    alertBox.classList.remove('hidden');
  }

  function clearAlert() {
    if (!alertBox) return;
    alertBox.classList.add('hidden');
    alertBox.textContent = '';
  }

  // Password visibility toggles
  document.querySelectorAll('[data-toggle-password]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetId = btn.getAttribute('data-toggle-password');
      const input = document.getElementById(targetId);
      if (!input) return;
      const isPassword = input.type === 'password';
      input.type = isPassword ? 'text' : 'password';
      btn.textContent = isPassword ? 'Hide' : 'Show';
    });
  });

  // Password strength meter on register page
  const passwordInput = document.getElementById('password');
  const strengthFill = document.getElementById('strengthFill');
  const strengthLabel = document.getElementById('strengthLabel');

  if (passwordInput && strengthFill && strengthLabel) {
    passwordInput.addEventListener('input', () => {
      const val = passwordInput.value;
      let score = 0;
      if (val.length >= 6) score += 1;
      if (val.length >= 10) score += 1;
      if (/[A-Z]/.test(val) && /[a-z]/.test(val)) score += 1;
      if (/[0-9]/.test(val) || /[^A-Za-z0-9]/.test(val)) score += 1;

      const levels = [
        { width: '15%', color: '#ef4444', label: 'Too short' },
        { width: '35%', color: '#f59e0b', label: 'Fair' },
        { width: '65%', color: '#3b82f6', label: 'Good' },
        { width: '85%', color: '#10b981', label: 'Strong' },
        { width: '100%', color: '#059669', label: 'Excellent' },
      ];
      const level = val.length === 0 ? { width: '0%', color: '#e2e8f0', label: 'Weak' } : levels[score];
      strengthFill.style.width = level.width;
      strengthFill.style.backgroundColor = level.color;
      strengthLabel.textContent = level.label;
    });
  }

  // Login Form
  const loginForm = document.getElementById('loginForm');
  if (loginForm) {
    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearAlert();

      const email = document.getElementById('email').value.trim();
      const password = document.getElementById('password').value;
      const submitBtn = document.getElementById('loginSubmitBtn');

      if (!email || !password) {
        showAlert('Please enter both your email and password.');
        return;
      }

      try {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Signing in...';

        const res = await apiFetch('/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });

        setSession(res.data.token, res.data.user);
        showToast('Welcome back to TaskFlow!', 'success');
        window.location.href = 'index.html';
      } catch (err) {
        showAlert(err.message || 'Unable to sign in.');
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Sign In';
      }
    });
  }

  // Demo Workspace Login
  const demoBtn = document.getElementById('demoLoginBtn');
  if (demoBtn) {
    demoBtn.addEventListener('click', async () => {
      clearAlert();
      try {
        demoBtn.disabled = true;
        demoBtn.textContent = 'Preparing Demo Workspace...';

        const res = await apiFetch('/auth/demo', { method: 'POST' });
        setSession(res.data.token, res.data.user);
        window.location.href = 'index.html';
      } catch (err) {
        showAlert(err.message || 'Could not launch demo workspace.');
      } finally {
        demoBtn.disabled = false;
        demoBtn.textContent = 'Launch Demo Workspace';
      }
    });
  }

  // Register Form
  const registerForm = document.getElementById('registerForm');
  if (registerForm) {
    registerForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearAlert();

      const name = document.getElementById('name').value.trim();
      const email = document.getElementById('email').value.trim();
      const password = document.getElementById('password').value;
      const confirmPassword = document.getElementById('confirmPassword').value;
      const submitBtn = document.getElementById('registerSubmitBtn');

      if (name.length < 2) {
        showAlert('Full name must be at least 2 characters.');
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        showAlert('Please enter a valid email address.');
        return;
      }
      if (password.length < 6) {
        showAlert('Password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        showAlert('Passwords do not match.');
        return;
      }

      try {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Creating account...';

        const res = await apiFetch('/auth/register', {
          method: 'POST',
          body: JSON.stringify({ name, email, password }),
        });

        setSession(res.data.token, res.data.user);
        showToast('Account created! Redirecting...', 'success');
        window.location.href = 'index.html';
      } catch (err) {
        showAlert(err.message || 'Registration failed.');
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Create Account';
      }
    });
  }
})();
