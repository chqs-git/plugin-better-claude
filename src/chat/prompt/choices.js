import { el } from '../../lib/dom.js';

// A list above the message box, which keeps the keyboard. A choice has a `label`, a `hint` and what to `run`.
export function createChoices() {
  const element = el('div', { className: 'choices', role: 'listbox', hidden: true });
  let choices = [];
  let selected = 0;

  function select(index) {
    selected = index;
    [...element.children].forEach((node, at) => { node.ariaSelected = String(at === selected); });
    element.children[selected]?.scrollIntoView({ block: 'nearest' });
  }

  function show(next) {
    choices = next;
    element.hidden = !choices.length;
    element.replaceChildren(...choices.map(({ label, hint, run }) => el('div', {
      role: 'option',
      // Or the message box would lose the keyboard.
      onpointerdown: (event) => event.preventDefault(),
      onclick: run,
    }, el('span', { className: 'label', textContent: label }), hint && el('span', { className: 'hint', textContent: hint }))));
    select(0);
  }

  return {
    element,
    show,
    isOpen: () => choices.length > 0,
    move: (step) => select((selected + step + choices.length) % choices.length),
    current: () => choices[selected],
  };
}
