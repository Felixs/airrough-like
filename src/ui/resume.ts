/** A short message in the corner that fades away. */
export function showNotice(root: HTMLElement, text: string): void {
  const el = document.createElement('div');
  el.className = 'notice';
  el.setAttribute('role', 'status');
  el.textContent = text;
  root.appendChild(el);
  setTimeout(() => el.remove(), 6000);
}

/**
 * An error notice that stays until dismissed, with a Copy button for the bug report (used when copying it straight
 * away was refused: a click lets the browser copy).
 */
export function showErrorReport(root: HTMLElement, text: string, copy: () => Promise<boolean>): void {
  const el = document.createElement('div');
  el.className = 'notice notice-error';
  el.setAttribute('role', 'alert');
  const message = document.createElement('p');
  message.textContent = text;
  const actions = document.createElement('div');
  actions.className = 'notice-actions';
  const copyButton = document.createElement('button');
  copyButton.type = 'button';
  copyButton.textContent = 'Copy bug report';
  copyButton.addEventListener('click', () => {
    void copy().then((ok) => (copyButton.textContent = ok ? 'Copied' : 'Copy failed: select the text above'));
  });
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = 'Close';
  close.addEventListener('click', () => el.remove());
  actions.append(copyButton, close);
  el.append(message, actions);
  root.appendChild(el);
}
