// Runs inside the frames. All that comes out of one is a submitted form, so everything is told with one.
export const TELL = `
function tell(name, value) {
  const form = document.createElement('form');
  form.hidden = true;
  form.dataset.told = '';
  form.append(Object.assign(document.createElement('textarea'), { name, value }));
  document.body.append(form);
  form.requestSubmit();
  form.remove();
}`;

export const LINK_SCRIPT = `{${TELL}
document.addEventListener('click', (event) => {
  const link = event.target.closest('a[href]');
  if (!link || event.defaultPrevented || link.getAttribute('href').startsWith('#')) return;
  event.preventDefault();
  tell('link', link.href.baseVal ?? link.href);
});
}`;

// The chat does not hear the keys that are pressed in a frame.
export const OPEN_SCRIPT = `{${TELL}
document.addEventListener('keydown', (event) => {
  if (!event.metaKey || !event.shiftKey || event.ctrlKey || event.altKey || event.key.toLowerCase() !== 'f') return;
  event.preventDefault();
  if (!event.repeat) tell('large', 'toggle');
});
}`;
