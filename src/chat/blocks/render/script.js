import { TELL } from '../frame/script.js';

// `helper/src/chat/rules.md` describes this kit to Claude, so both change together.
export const KIT_SCRIPT = `{${TELL}
const SENT_MS = 1600;
const text = (value) => (value instanceof File ? value.name : value);
window.send = (message) => tell('prompt', String(message));

function confirmSent(button) {
  if (!button || button.disabled) return;
  const label = [...button.childNodes];
  button.disabled = true;
  button.replaceChildren('✓ Sent');
  setTimeout(() => { button.disabled = false; button.replaceChildren(...label); }, SENT_MS);
}

document.addEventListener('click', (event) => {
  const sender = event.target.closest('[data-prompt]:not(form)');
  if (!sender || event.defaultPrevented) return;
  // It may be a link, or the button of a form.
  event.preventDefault();
  send(sender.dataset.prompt);
  if (sender.localName === 'button') confirmSent(sender);
});

document.addEventListener('submit', (event) => {
  const { target: form, submitter } = event;
  if (event.defaultPrevented || 'told' in form.dataset) return;
  event.preventDefault();
  const fields = [...new FormData(form, submitter)].map(([name, value]) => name + ': ' + text(value));
  send([form.dataset.prompt, ...fields].filter(Boolean).join('\\n'));
  confirmSent(submitter);
});

const shown = [];
const showValues = () => shown.forEach(({ input, output }) => { output.textContent = input.value; });

function addValue(input) {
  const output = document.createElement('output');
  const row = Object.assign(document.createElement('span'), { className: 'value-row' });
  input.replaceWith(row);
  const end = (label) => (label ? [Object.assign(document.createElement('small'), { textContent: label })] : []);
  row.append(...end(input.dataset.minLabel), input, ...end(input.dataset.maxLabel), output);
  shown.push({ input, output });
}

// The app puts back what was typed after this, and says so with a message.
const showValuesLater = () => setTimeout(showValues);
document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('input[type=range], input[type=color]').forEach(addValue);
  showValuesLater();
});
addEventListener('message', showValuesLater);
addEventListener('input', showValues);
addEventListener('reset', showValuesLater);
}`;
