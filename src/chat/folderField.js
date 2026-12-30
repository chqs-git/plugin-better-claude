import { el } from '../lib/dom.js';

// `chooseFolder` gives false when it did not succeed.
export function createFolderField({ chooseFolder }) {
  const element = el('input', { className: 'folder', hidden: true, ariaLabel: 'Folder for Claude', placeholder: 'Folder to work in, like /Users/me/app' });

  element.addEventListener('keydown', async (event) => {
    if (event.key !== 'Enter' || event.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    const text = element.value.trim();
    if (!text) return;
    element.value = '';
    if (!(await chooseFolder(text)) && !element.value) element.value = text;
  });

  return {
    element,
    focus: () => element.focus(),
    fill: (path) => { element.value = path; },
  };
}
