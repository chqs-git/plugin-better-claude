import { createConversation } from './conversation.js';
import { createView } from './view.js';

const argumentsFor = (session) => (session ? ['--resume', session] : []);

// Without a folder, the pane asks for one.
export function newChatOptions(modulo) {
  const folder = modulo.currentFolder();
  return folder ? { folder } : {};
}

export function chatPane(modulo) {
  const statuses = new Map();

  function open(pane) {
    const conversation = createConversation();
    let { folder, session } = pane.options;
    let isCaughtUp = false;
    let isAskingFolder = false;

    const start = () => helper.start({ args: argumentsFor(session), folder });

    async function send(content) {
      try {
        await start();
        await helper.send({ type: 'user', message: { role: 'user', content } });
        return true;
      } catch (error) {
        tell(error);
        return false;
      }
    }

    function askFolder(isAsking) {
      isAskingFolder = isAsking;
      view.askFolder(isAsking);
    }

    async function chooseFolder(chosen) {
      try {
        if (!chosen.startsWith('/')) throw new Error('Give the whole path of the folder, like /Users/me/app.');
        await helper.start({ args: argumentsFor(session), folder: chosen });
        folder = chosen;
        askFolder(false);
        await pane.save({ folder });
        return true;
      } catch (error) {
        tell(error);
        return false;
      }
    }

    const view = createView(pane.element, { send, chooseFolder });

    function tell(error) {
      conversation.note(error.message);
      view.draw(conversation);
    }

    function show() {
      if (!isCaughtUp) return;
      view.draw(conversation);
      if (conversation.status !== statuses.get(pane.id)) {
        statuses.set(pane.id, conversation.status);
        modulo.refresh();
      }
      if (conversation.session !== undefined && conversation.session !== session) {
        session = conversation.session;
        pane.save({ session }).catch(tell);
      }
    }

    const helper = modulo.helpers.connect(pane.id, {
      onMessage(message) {
        conversation.take(message);
        show();
      },
      onCaughtUp(isRunning) {
        isCaughtUp = true;
        show();
        if (isRunning) return;
        // Without a folder modulo would run Claude in the home folder.
        if (folder || session) start().catch(tell);
        else askFolder(true);
      },
      onExit() {
        conversation.end('The chat’s helper has ended. Your next message starts it again.');
        conversation.status = null;
        show();
      },
    });

    return {
      focus: view.focus,
      update: (options) => {
        if (isAskingFolder && options.folder) chooseFolder(options.folder);
        else folder = options.folder ?? folder;
      },
      close: () => statuses.delete(pane.id),
    };
  }

  return {
    type: 'claude',
    title: () => 'Claude',
    status: ({ id }) => statuses.get(id) ?? null,
    split: { label: 'Claude', icon: 'bot', options: () => newChatOptions(modulo) },
    open,
  };
}
