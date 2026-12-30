import { el } from '../lib/dom.js';

const MODES = [
  { value: 'default', label: 'Ask before edits' },
  { value: 'acceptEdits', label: 'Accept edits' },
  { value: 'plan', label: 'Plan' },
  { value: 'auto', label: 'Auto' },
];

function createPicker(label, pick) {
  const element = el('select', { ariaLabel: label, title: label, hidden: true, onchange: () => pick(element.value) });
  let shown = '';
  return {
    element,
    draw(choices, value) {
      element.hidden = !value;
      if (!value) return;
      const all = choices.some((choice) => choice.value === value) ? choices : [{ value, label: value }, ...choices];
      const next = JSON.stringify(all);
      // Redrawing the choices would close the open menu.
      if (next !== shown) element.replaceChildren(...all.map((choice) => el('option', { value: choice.value, textContent: choice.label })));
      shown = next;
      element.value = value;
    },
  };
}

// “default” is another name for one of the others.
const namedModels = (models) => models.filter(({ value }) => value !== 'default');

export function createPickers({ change }) {
  const model = createPicker('Model', (value) => change({ subtype: 'set_model', model: value }));
  const effort = createPicker('Effort', (value) => change({ subtype: 'apply_flag_settings', settings: { effortLevel: value } }));
  const mode = createPicker('Permission mode', (value) => change({ subtype: 'set_permission_mode', mode: value }));

  return {
    element: el('div', { className: 'pickers' }, model.element, effort.element, mode.element),
    draw({ settings, models }) {
      const named = namedModels(models);
      const current = named.find(({ value, resolvedModel }) => settings.model === resolvedModel || settings.model === value);
      model.draw(named.map(({ value, displayName }) => ({ value, label: displayName })), current?.value ?? settings.model);
      const levels = current?.supportedEffortLevels ?? [];
      effort.draw(levels.map((level) => ({ value: level, label: `${level} effort` })), levels.length ? settings.effort : null);
      mode.draw(MODES, settings.mode);
    },
  };
}
