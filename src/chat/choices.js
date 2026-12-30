import { el } from '../lib/dom.js';

// A list that leaves the keyboard to what it belongs to. A choice has a `label`, a `hint` and what to `run`.
export function createChoices() {
  const element = el('div', { className: 'choices', role: 'listbox', hidden: true });
  let choices = [];
  let selected = 0;

  function select(index) {
    selected = index;
    [...element.children].forEach((node, at) => { node.ariaSelected = String(at === selected); });
    element.children[selected]?.scrollIntoView({ block: 'nearest' });
  }

  function pick(index) {
    if (!choices[index]) return;
    select(index);
    choices[index].run();
  }

  function show(next, at = 0) {
    choices = next;
    element.hidden = !choices.length;
    element.replaceChildren(...choices.map(({ label, hint }, index) => el('div', {
      role: 'option',
      // Or what has the keyboard would lose it.
      onpointerdown: (event) => event.preventDefault(),
      onclick: () => pick(index),
    }, el('span', { className: 'label', textContent: label }), hint && el('span', { className: 'hint', textContent: hint }))));
    select(at);
  }

  return {
    element,
    show,
    isOpen: () => choices.length > 0,
    move: (step) => select((selected + step + choices.length) % choices.length),
    current: () => choices[selected],
    pick,
  };
}
