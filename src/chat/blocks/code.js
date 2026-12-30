import { el } from '../../lib/dom.js';
import { loadScript } from '../../lib/script.js';

async function highlight(code, language) {
  await loadScript('vendor/highlight.min.js');
  const { hljs } = window;
  // It escapes the code, so this adds nothing but its own spans.
  if (hljs.getLanguage(language)) code.innerHTML = hljs.highlight(code.textContent, { language, ignoreIllegals: true }).value;
}

export function codeBlock({ language, text }) {
  const code = el('code', { textContent: text });
  // Plain text is fine too.
  if (language) highlight(code, language).catch(() => {});
  return { label: language || 'text', body: el('pre', {}, code) };
}
