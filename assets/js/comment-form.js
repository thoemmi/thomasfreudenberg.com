(() => {
  const form = document.getElementById('comment-worker-form');
  if (!form) return;

  const notice = document.getElementById('comment-worker-notice');
  const button = form.querySelector('button[type="submit"]');
  let pendingSubmission;
  let widgetId;

  function loadTurnstile() {
    if (window.turnstile) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      const finish = error => {
        clearTimeout(timeout);
        if (error) { script.remove(); reject(error); }
        else resolve();
      };
      const timeout = setTimeout(() => finish(new Error('Security script timed out')), 15000);
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.async = true;
      script.onload = () => finish(window.turnstile ? null : new Error('Security script unavailable'));
      script.onerror = () => finish(new Error('Security script unavailable'));
      try { document.head.appendChild(script); }
      catch (error) { finish(error); }
    });
  }

  async function securityToken(widget) {
    await loadTurnstile();
    return new Promise((resolve, reject) => {
      const fail = () => { clearTimeout(timeout); reject(new Error('Security check failed')); };
      const timeout = setTimeout(fail, 120000);
      try {
        widgetId = window.turnstile.render(widget, {
          sitekey: widget.dataset.sitekey,
          callback(token) {
            if (typeof token !== 'string' || !token) { fail(); return; }
            clearTimeout(timeout);
            resolve(token);
          },
          'error-callback': fail,
          'expired-callback': fail,
          'timeout-callback': fail,
          retry: 'never',
          'refresh-expired': 'never',
          'refresh-timeout': 'never',
          'response-field': false
        });
      } catch { fail(); }
    });
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (button.disabled || !form.reportValidity()) return;
    button.disabled = true;
    notice.hidden = true;
    let verified = false;

    try {
      const widget = document.getElementById('comment-turnstile');
      if (!widget) {
        notice.textContent = 'Comment submission is currently unavailable. Please try again later.';
        return;
      }
      notice.textContent = 'Checking your submission. Please complete the security check if prompted.';
      notice.hidden = false;
      const token = await securityToken(widget);
      verified = true;
      if (!form.reportValidity()) {
        notice.textContent = 'Please check the comment fields before submitting again.';
        return;
      }
      const fields = new FormData(form);
      const payload = Object.fromEntries(['slug', 'name', 'message', 'email', 'url']
        .map(name => [name, fields.get(name)]));
      const submissionFields = JSON.stringify(payload);
      payload.turnstileToken = token;
      if (!pendingSubmission || pendingSubmission.fields !== submissionFields) {
        pendingSubmission = { fields: submissionFields, id: crypto.randomUUID() };
      }
      payload.submissionId = pendingSubmission.id;
      const response = await fetch(form.action, {
        method: 'POST',
        mode: 'same-origin',
        redirect: 'error',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (response.status === 429) {
        notice.textContent = 'Too many submission attempts. Please wait a minute and try again.';
        return;
      }
      if (!response.ok) throw new Error('Submission failed');
      pendingSubmission = undefined;
      notice.textContent = 'Your comment was submitted for review.';
      form.reset();
    } catch {
      notice.textContent = verified
        ? 'Comment submission is currently unavailable. Please try again later.'
        : 'The security check could not be completed. Please try submitting again.';
    } finally {
      if (widgetId !== undefined) {
        try { window.turnstile.remove(widgetId); } catch { /* Do not start another challenge on cleanup. */ }
        widgetId = undefined;
      }
      notice.hidden = false;
      button.disabled = false;
    }
  });
})();
