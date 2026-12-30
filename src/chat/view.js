function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

// WebKit ends a composition before the Enter that accepts it, which then only has this key code.
const isComposing = (event) => event.isComposing || event.keyCode === 229;

// `send` and `chooseFolder` give false when they did not succeed.
export function createView(element, { send, chooseFolder }) {
  const log = el('div', { className: 'better-claude-log', role: 'log' });
  const live = el('p', { className: 'claude' });
  const prompt = el('textarea', { rows: 3, ariaLabel: 'Message to Claude', placeholder: 'Message Claude' });
  const folder = el('input', { hidden: true, ariaLabel: 'Folder for Claude', placeholder: 'Folder to work in, like /Users/me/app' });
  let drawn = 0;
  let isAtEnd = true;
  let scrollTop = 0;

  function onEnter(field, act) {
    field.addEventListener('keydown', async (event) => {
      if (event.key !== 'Enter' || event.shiftKey || isComposing(event)) return;
      event.preventDefault();
      const text = field.value.trim();
      if (!text) return;
      field.value = '';
      if (!(await act(text)) && !field.value) field.value = text;
    });
  }
  onEnter(prompt, send);
  onEnter(folder, chooseFolder);

  log.addEventListener('scroll', () => {
    if (!log.clientHeight) return;
    scrollTop = log.scrollTop;
    isAtEnd = log.scrollHeight - scrollTop - log.clientHeight < 40;
  });
  const restoreScroll = () => {
    log.scrollTop = isAtEnd ? log.scrollHeight : scrollTop;
  };
  // A pane loses its scroll position while its tab is not shown.
  new ResizeObserver(restoreScroll).observe(log);

  const field = () => (folder.hidden ? prompt : folder);

  element.append(el('div', { className: 'better-claude' }, log, folder, prompt));

  return {
    focus: () => field().focus(),
    askFolder(isAsking) {
      const hadFocus = field() === document.activeElement;
      folder.hidden = !isAsking;
      prompt.hidden = isAsking;
      if (hadFocus) field().focus();
    },
    draw({ entries, live: text }) {
      live.remove();
      for (const entry of entries.slice(drawn)) log.append(el('p', { className: entry.from, textContent: entry.text }));
      drawn = entries.length;
      live.textContent = text;
      if (text) log.append(live);
      if (isAtEnd) restoreScroll();
    },
  };
}
