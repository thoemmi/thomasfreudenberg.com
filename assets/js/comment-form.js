(() => {
  const form = document.getElementById('comment-worker-form');
  if (!form) return;

  const notice = document.getElementById('comment-worker-notice');
  const button = form.querySelector('button[type="submit"]');
  let pendingSubmission;
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (button.disabled) return;
    button.disabled = true;
    notice.hidden = true;
    let submitted = false;

    try {
      const fields = new FormData(form);
      const payload = Object.fromEntries(['slug', 'name', 'message', 'email', 'url']
        .map(name => [name, fields.get(name)]));
      const submissionFields = JSON.stringify(payload);
      payload.turnstileToken = fields.get('cf-turnstile-response');
      if (!payload.turnstileToken) {
        notice.textContent = document.getElementById('comment-turnstile')
          ? 'Please complete the security check before submitting your comment.'
          : 'Comment submission is currently unavailable. Please try again later.';
        return;
      }
      if (!pendingSubmission || pendingSubmission.fields !== submissionFields) {
        pendingSubmission = { fields: submissionFields, id: crypto.randomUUID() };
      }
      payload.submissionId = pendingSubmission.id;
      submitted = true;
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
      notice.textContent = 'Comment submission is currently unavailable. Please try again later.';
    } finally {
      if (submitted && window.turnstile && document.getElementById('comment-turnstile')) {
        try { window.turnstile.reset('#comment-turnstile'); } catch { /* Widget may not have loaded. */ }
      }
      notice.hidden = false;
      button.disabled = false;
    }
  });
})();
