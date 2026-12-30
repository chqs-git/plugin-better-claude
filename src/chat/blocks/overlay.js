import { iconButton, setIcon } from '../../lib/icon.js';

const OPEN = { icon: 'open', label: 'Open', shortcut: '⇧⌘F' };
const CLOSE = { icon: 'close', label: 'Close', shortcut: 'Esc' };

const isLarge = (block) => block.matches(':popover-open');

export const hasOpenBlock = (node) => node.querySelector('.expandable:popover-open') !== null;

export const isInOpenBlock = (node) => isLarge(node.closest('.expandable'));

const isShortcut = ({ key, metaKey, shiftKey, ctrlKey, altKey }) => metaKey && shiftKey && !ctrlKey && !altKey && key.toLowerCase() === 'f';

// Adds the button to `head`, and lets the shortcut find `block`.
export function expandable(block, head) {
  head.append(iconButton('expand', OPEN));
  block.classList.add('expandable');
  block.tabIndex = 0;
  return block;
}

// The block that has the keyboard, or else the last one in view.
export function blockToOpen(blocks, focused, view) {
  const isInView = (block) => {
    const { top, bottom } = block.getBoundingClientRect();
    return block.checkVisibility() && bottom > view.top && top < view.bottom;
  };
  return blocks.findLast((block) => block.contains(focused)) ?? blocks.findLast(isInView);
}

// Opens the blocks in `root` large over the app, with their button or the shortcut.
export function followOpening({ root, scroller, openOverlay, tell, whenClosed }) {
  let opened = null;

  function open(block) {
    const button = block.querySelector('.expand');
    const frames = [...block.querySelectorAll('.framed')].map((frame) => ({ frame, height: frame.style.height }));
    try {
      const overlay = openOverlay({
        element: block,
        onClose() {
          opened = null;
          // A page as tall as its frame would never give back the height it had here.
          frames.forEach(({ frame, height }) => { frame.style.height = height; });
          setIcon(button, OPEN);
          whenClosed();
        },
      });
      opened = { block, overlay };
      setIcon(button, CLOSE);
    } catch (error) {
      tell(error);
    }
  }

  function toggle(block) {
    if (opened && opened.block === block) opened.overlay.close();
    else if (block) open(block);
  }

  function blockForShortcut() {
    const { activeElement } = document;
    if (opened && !opened.block.contains(activeElement)) return opened.block;
    return blockToOpen([...scroller.querySelectorAll('.expandable')], activeElement, scroller.getBoundingClientRect());
  }

  root.addEventListener('click', (event) => {
    const button = event.target.closest('.expand');
    const summary = event.target.closest('.expandable > summary');
    // An open diff shows all of it, so folding would only be seen after it is closed.
    if (button || (summary && isInOpenBlock(summary))) event.preventDefault();
    if (button) toggle(button.closest('.expandable'));
  });

  root.addEventListener('keydown', (event) => {
    if (!isShortcut(event)) return;
    event.preventDefault();
    if (event.repeat) return;
    toggle(blockForShortcut());
  });

  return { toggleAround: (node) => toggle(node.closest('.expandable')) };
}
