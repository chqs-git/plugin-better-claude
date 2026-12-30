import { isWebAddress } from '../../../lib/address.js';
import { isInOpenBlock } from '../overlay.js';
import { createPressGate } from './press.js';
import { LINK_SCRIPT, OPEN_SCRIPT } from './script.js';

// A scroll bar takes width, which makes the page taller, which keeps the scroll bar.
const NO_SCROLL_BAR = '<style>::-webkit-scrollbar { display: none; }</style>';
const TOO_MANY = 'A block sent more than one message at once. Only the first was sent. Wait a few seconds before you press again.';

// Frames whose pages can send a message to the chat, open links and be opened large. What they say arrives as a submitted form.
export function frameOpener({ open, send, openLink, tell, toggleOpen }) {
  return ({ html, title }) => {
    // A press in a frame counts for the page around it too.
    const isPressed = () => frame.element.contains(document.activeElement) && navigator.userActivation.isActive;
    const maySend = createPressGate({ isPressed, whenRefused: () => tell(new Error(TOO_MANY)) });
    const mayOpen = createPressGate({ isPressed, whenRefused: () => {} });
    const mayEnlarge = createPressGate({ isPressed, whenRefused: () => {} });
    const frame = open({
      // After the doctype, which must stay first.
      html: `${html}${NO_SCROLL_BAR}<script>${LINK_SCRIPT}${OPEN_SCRIPT}</script>`,
      title,
      onSubmit({ prompt, link, large }) {
        if (typeof prompt === 'string' && prompt.trim() && maySend()) send(prompt.replaceAll('\r\n', '\n').trim());
        if (typeof link === 'string' && isWebAddress(link) && mayOpen()) openLink(link);
        if (large === 'toggle' && (isInOpenBlock(frame.element) || mayEnlarge())) toggleOpen(frame.element);
      },
    });
    frame.element.classList.add('framed');
    return frame;
  };
}
