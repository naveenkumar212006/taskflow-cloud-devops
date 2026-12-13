(function () {
  const TOKEN_KEY = 'taskflow_token';
  const USER_KEY = 'taskflow_user';
  const THEME_KEY = 'taskflow_theme';

  function getApiBase() {
    if (window.location.protocol === 'file:') {
      return 'http://localhost:5001/api';
    }
    return '/api';
  }

  function getToken() {
    return localStorage.getItem(TOKEN_KEY);
  }

  function setSession(token, user) {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  }

  function clearSession() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  }

  function getStoredUser() {
    try {
      const raw = localStorage.getItem(USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function applyTheme(theme) {
    const resolved = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', resolved);
    localStorage.setItem(THEME_KEY, resolved);
    const btn = document.getElementById('themeToggleBtn');
    if (btn) {
      btn.innerHTML = resolved === 'dark' ? '&#9728;' : '&#9790;';
      btn.title = resolved === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode';
    }
  }

  function initTheme() {
    const saved = localStorage.getItem(THEME_KEY) || 'light';
    applyTheme(saved);
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute('data-theme') || 'light';
    applyTheme(current === 'dark' ? 'light' : 'dark');
  }

  function showToast(message, type = 'info') {
    const container = document.getElementById('toastContainer');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    container.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(8px)';
      toast.style.transition = 'all 0.2s ease';
      setTimeout(() => toast.remove(), 220);
    }, 3000);
  }

  async function apiFetch(endpoint, options = {}) {
    const token = getToken();
    const headers = {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    };

    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const response = await fetch(`${getApiBase()}${endpoint}`, {
      ...options,
      headers,
    });

    const data = await response.json().catch(() => ({}));

    if (response.status === 401 && !endpoint.startsWith('/auth/login') && !endpoint.startsWith('/auth/register')) {
      clearSession();
      window.location.href = 'login.html';
      throw new Error(data.message || 'Session expired');
    }

    if (!response.ok) {
      throw new Error(data.message || `Request failed (${response.status})`);
    }

    return data;
  }

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getInitials(name) {
    const parts = String(name || 'TF').trim().split(/\s+/);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function formatDueDate(dateStr, status = 'todo') {
    if (!dateStr) return { text: 'No due date', state: 'none' };

    const todayStr = new Date().toISOString().slice(0, 10);
    const dueDay = dateStr.slice(0, 10);
    const parsed = new Date(`${dueDay}T00:00:00`);
    if (Number.isNaN(parsed.getTime())) return { text: dateStr, state: 'none' };

    const formatted = parsed.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
    });

    if (status === 'done') {
      return { text: formatted, state: 'none' };
    }
    if (dueDay < todayStr) {
      return { text: `Overdue · ${formatted}`, state: 'overdue' };
    }
    if (dueDay === todayStr) {
      return { text: `Today · ${formatted}`, state: 'today' };
    }
    return { text: formatted, state: 'upcoming' };
  }

  function requireAuth() {
    if (!getToken()) {
      window.location.href = 'login.html';
      return false;
    }
    return true;
  }

  function redirectIfAuthenticated() {
    if (getToken()) {
      window.location.href = 'index.html';
      return true;
    }
    return false;
  }

  initTheme();

  window.TaskFlowApp = {
    apiFetch,
    getToken,
    setSession,
    clearSession,
    getStoredUser,
    toggleTheme,
    showToast,
    escapeHtml,
    getInitials,
    formatDueDate,
    requireAuth,
    redirectIfAuthenticated,
  };
})();
