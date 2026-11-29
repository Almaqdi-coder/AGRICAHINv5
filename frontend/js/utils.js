export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[ch]));
}

export function shortHash(hash, head = 10, tail = 6) {
  if (!hash) return '\u2014';
  const str = String(hash);
  if (str.length <= head + tail + 3) return str;
  return `${str.slice(0, head)}\u2026${str.slice(-tail)}`;
}

export function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

export function formatDateTime(iso) {
  if (!iso) return '\u2014';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString('en-GB', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export function unitLabel(unitCode) {
  return ['kg', 'L', 'items'][Number(unitCode)] || 'kg';
}

export function formatQuantity(value, unitCode) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '\u2014';
  const formatted = Number(unitCode) === 2
    ? String(Math.round(num))
    : Number(num.toFixed(3)).toString();
  return `${formatted} ${unitLabel(unitCode)}`;
}

export function showToast(message) {
  const el = document.getElementById('app-toast');
  if (!el) return;
  el.textContent = message;
  el.classList.add('is-visible');
  clearTimeout(window.__agriToastTimer);
  window.__agriToastTimer = setTimeout(() => {
    el.classList.remove('is-visible');
  }, 3400);
}

export function openDialog({ title, kicker, bodyHtml, dialogClass = '', onMount }) {
  const dialog = document.getElementById('app-dialog');
  if (!dialog) return;
  dialog.className = dialogClass ? `app-dialog ${dialogClass}` : 'app-dialog';
  dialog.innerHTML = `
    <div class="dialog-head">
      <div>
        ${kicker ? `<span class="kicker">${escapeHtml(kicker)}</span>` : ''}
        <h2 id="dialog-title">${escapeHtml(title)}</h2>
      </div>
      <button type="button" class="btn btn-ghost btn-sm" id="dialog-close-x" aria-label="Close dialog">Close</button>
    </div>
    <div class="dialog-body">${bodyHtml}</div>
  `;
  const closeBtn = dialog.querySelector('#dialog-close-x');
  if (closeBtn) closeBtn.onclick = () => dialog.close();
  dialog.onclick = (e) => {
    if (e.target === dialog) dialog.close();
  };
  if (typeof onMount === 'function') onMount(dialog);
  if (!dialog.open) dialog.showModal();
}

export function closeDialog() {
  const dialog = document.getElementById('app-dialog');
  if (dialog?.open) dialog.close();
}

export function downloadTextFile(filename, content, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
