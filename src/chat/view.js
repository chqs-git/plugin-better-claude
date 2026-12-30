import { el, isComposing } from '../lib/dom.js';
import { createActivity } from './activity.js';
import { createFolderField } from './folderField.js';
import { createPickers } from './pickers.js';
import { createPrompt } from './prompt/prompt.js';
import { createTranscript } from './transcript/transcript.js';

export function createView(element, { place, send, tell, stop, change, ownCommands, chooseFolder, openLink, savePlace }) {
  const transcript = createTranscript({ place, openLink, savePlace });
  const activity = createActivity({ stop });
  const pickers = createPickers({ change });
  const folder = createFolderField({ chooseFolder });
  const prompt = createPrompt({
    ownCommands,
    tell,
    send(content) {
      transcript.follow();
      return send(content);
    },
  });
  const message = el('div', { className: 'message' }, prompt.element, pickers.element);
  const root = el('div', { className: 'better-claude' }, transcript.element, activity.element, folder.element, message);
  let isWorking = false;
  let drawing;

  root.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !isWorking || isComposing(event)) return;
    event.preventDefault();
    stop();
  });
  element.append(root);

  const field = () => (folder.element.hidden ? prompt : folder);

  function draw(conversation) {
    isWorking = Boolean(conversation.activity);
    transcript.draw(conversation);
    activity.draw(conversation.activity);
    pickers.draw(conversation);
    prompt.draw(conversation);
  }

  return {
    focus: () => field().focus(),
    drop: (paths) => (folder.element.hidden ? prompt.insertPaths(paths) : folder.fill(paths[0])),
    offer: prompt.offer,
    follow: transcript.follow,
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
      activity.end();
    },
  };
}
