import { addressOf, isWebAddress } from '../lib/address.js';
import { el, isComposing } from '../lib/dom.js';
import { createActivity } from './activity.js';
import { createApproval } from './approval/approval.js';
import { createBlocks } from './blocks/blocks.js';
import { followOpening } from './blocks/overlay.js';
import { createFolderField } from './folderField.js';
import { createPickers } from './pickers.js';
import { createPrompt } from './prompt/prompt.js';
import { createTranscript } from './transcript/transcript.js';

export function createView(element, { place, send, tell, stop, answer, change, ownCommands, chooseFolder, openLink, openFrame, openOverlay, askFile, dropFile, savePlace }) {
  function follow(content) {
    transcript.follow();
    return send(content);
  }

  const blocks = createBlocks({ openFrame, askFile, dropFile, openLink, tell, send: follow, toggleOpen: (node) => opening.toggleAround(node) });
  const transcript = createTranscript({ place, savePlace, blocks });
  const activity = createActivity({ stop });
  const pickers = createPickers({ change });
  const approval = createApproval({ answer });
  const folder = createFolderField({ chooseFolder });
  const prompt = createPrompt({
    ownCommands,
    tell,
    send: follow,
  });
  const message = el('div', { className: 'message' }, prompt.element, pickers.element);
  const root = el('div', { className: 'better-claude' }, transcript.element, activity.element, folder.element, approval.element, message);
  const opening = followOpening({ root, scroller: transcript.element, openOverlay, tell, whenClosed: catchUp });
  let isWorking = false;
  let drawing;

  root.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !isWorking || isComposing(event)) return;
    event.preventDefault();
    stop();
  });

  function onLink(event) {
    const link = event.target.closest('a');
    if (!link) return;
    // The app's own page would go there otherwise.
    event.preventDefault();
    const address = addressOf(link);
    if (event.type === 'click' && isWebAddress(address)) openLink(address);
  }
  root.addEventListener('click', onLink);
  root.addEventListener('auxclick', onLink);
  element.append(root);

  // A message that was begun keeps the keyboard, or the next key could answer Claude by accident.
  function field() {
    if (!folder.element.hidden) return folder;
    return approval.isOpen() && prompt.isUnused() ? approval : prompt;
  }

  function catchUp() {
    transcript.catchUp();
    // What had the keyboard may just have been drawn anew.
    if (document.activeElement === document.body) field().focus();
  }

  function drawApproval([oldest]) {
    const { activeElement } = document;
    const wasAnswering = approval.element.contains(activeElement);
    const wasTyping = approval.isTyping();
    if (!approval.draw(oldest)) return;
    // What is still being typed must not answer the next approval.
    if (wasTyping) prompt.focus();
    else if (wasAnswering && approval.isOpen()) approval.focus();
    else if (wasAnswering || prompt.element.contains(activeElement)) field().focus();
  }

  function draw(conversation) {
    isWorking = Boolean(conversation.activity);
    transcript.draw(conversation);
    activity.draw(conversation.activity);
    pickers.draw(conversation);
    prompt.draw(conversation);
    drawApproval(conversation.approvals);
  }

  return {
    focus: () => field().focus(),
    drop: (paths) => (folder.element.hidden ? prompt.insertPaths(paths) : folder.fill(paths[0])),
    offer: prompt.offer,
    follow: transcript.follow,
    takeFile: blocks.takeFile,
    askFilesAgain: blocks.askFilesAgain,
    restyle: blocks.restyle,
    askFolder(isAsking) {
      const hadFocus = root.contains(document.activeElement);
      folder.element.hidden = !isAsking;
      message.hidden = isAsking;
      if (hadFocus) field().focus();
    },
    // Many messages can come between two frames.
    draw(conversation) {
      cancelAnimationFrame(drawing);
      drawing = requestAnimationFrame(() => draw(conversation));
    },
    end() {
      cancelAnimationFrame(drawing);
      transcript.end();
      blocks.endAll();
      activity.end();
    },
  };
}
