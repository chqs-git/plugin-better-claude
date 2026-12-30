import { createConversation } from './conversation.js';
import { SETTING_REQUESTS } from './pickers.js';
import { createView } from './view.js';

const SETTING_ARGUMENTS = { model: '--model', effort: '--effort', mode: '--permission-mode' };

// `panes` are the ones that the chat opened, for a helper that did not see them open.
export function argumentsFor({ id, panes }, { session, ...settings }) {
  const given = Object.entries(SETTING_ARGUMENTS).filter(([name]) => settings[name]);
  const about = ['--pane', id, ...(panes.length ? ['--panes', JSON.stringify(panes)] : [])];
  return [...about, ...(session ? ['--resume', session] : []), ...given.flatMap(([name, argument]) => [argument, settings[name]])];
}

// Without a folder, the pane asks for one.
export function newChatOptions(modulo) {
  const folder = modulo.currentFolder();
  return folder ? { folder } : {};
}

let lastRequest = 0;

function controlRequest(request) {
  lastRequest += 1;
  return { type: 'control_request', request_id: `page-${Date.now()}-${lastRequest}`, request };
}

export function chatPanes(modulo) {
  const statuses = new Map();
  const views = new Set();

  function open(pane) {
    const conversation = createConversation();
    const options = { ...pane.options };
    const changes = new Set();
    let isCaughtUp = false;
    let isAskingFolder = false;
    let isAskingSession = false;

    const start = (folder = options.folder) => helper.start({ args: argumentsFor({ id: pane.id, panes: conversation.panes }, options), folder });

    // Gives false when it did not succeed, and says why.
    async function attempt(act) {
      try {
        await act();
        return true;
      } catch (error) {
        tell(error);
        return false;
      }
    }

    const send = (content) => attempt(async () => {
      await start();
      await helper.send({ type: 'user', message: { role: 'user', content } });
    });

    const change = (request) => attempt(async () => {
      const message = controlRequest(request);
      changes.add(message.request_id);
      await start();
      await helper.send(message);
    }).then(show);

    // Which model and effort really apply. Asked before the change is answered, Claude still gives the old ones.
    function askSettingsAfter({ type, response }) {
      if (type !== 'control_response' || !changes.delete(response.request_id)) return;
      helper.send(controlRequest({ subtype: 'get_settings' })).catch(tell);
    }

    const stop = () => attempt(() => helper.send(controlRequest({ subtype: 'interrupt' })));

    const answer = ({ id }, response) => attempt(() => helper.send({
      type: 'control_response', response: { subtype: 'success', request_id: id, response },
    }));

    const askFile = (file) => attempt(async () => {
      await start();
      await helper.send({ type: 'file', file });
    });

    // A helper that is not running follows nothing.
    const dropFile = (file) => helper.send({ type: 'drop_file', file }).catch(() => {});

    const askSession = () => attempt(async () => {
      if (conversation.activity) throw new Error('Stop the reply before you resume another session.');
      await start();
      isAskingSession = true;
      await helper.send({ type: 'sessions' });
    });

    const resume = (session) => attempt(async () => {
      await helper.stop();
      conversation.session = session;
      save({ session });
      await start();
      await helper.send({ type: 'history', id: session });
      view.follow();
    });

    function offerSessions(sessions) {
      isAskingSession = false;
      if (!sessions.length) return tell(new Error('There are no past sessions in this folder.'));
      return view.offer(sessions.map(({ id, title }) => ({ label: title, run: () => resume(id) })), 'Resume a session: type to search, Esc to cancel');
    }

    function askFolder(isAsking) {
      isAskingFolder = isAsking;
      view.askFolder(isAsking);
    }

    const chooseFolder = (chosen) => attempt(async () => {
      if (!chosen.startsWith('/')) throw new Error('Give the whole path of the folder, like /Users/me/app.');
      await start(chosen);
      options.folder = chosen;
      askFolder(false);
      await pane.save({ folder: chosen });
    });

    const clear = () => send('/clear');
    const view = createView(pane.element, {
      place: options.place,
      send,
      tell,
      stop,
      answer,
      change,
      chooseFolder,
      ownCommands: [
        { name: 'resume', description: 'Resume a past session', run: askSession },
        { name: 'new', description: 'Start a new session', run: clear },
        { name: 'clear', description: 'Clear the conversation and start a new session', run: clear },
      ],
      openLink: (url) => modulo.panes.open({ type: 'web', options: { url } }),
      openFrame(frame) {
        if (!modulo.frames) throw new Error('This modulo is too old to show this. Update it.');
        return modulo.frames.open(frame);
      },
      openOverlay(overlay) {
        if (!modulo.overlays) throw new Error('This modulo is too old to open a block. Update it.');
        return modulo.overlays.open(overlay);
      },
      askFile,
      dropFile,
      savePlace: (place) => save({ place }),
    });
    views.add(view);

    function tell(error) {
      conversation.note(error.message);
      view.draw(conversation);
    }

    function save(changes) {
      Object.assign(options, changes);
      pane.save(changes).catch(tell);
    }

    function saveWhatChanged() {
      const { session, picked } = conversation;
      const known = { ...picked, ...(session !== undefined && { session }) };
      const changed = Object.entries(known).filter(([name, value]) => value !== options[name]);
      if (changed.length) save(Object.fromEntries(changed));
    }

    function show() {
      if (!isCaughtUp) return;
      view.draw(conversation);
      if (conversation.status !== statuses.get(pane.id)) {
        statuses.set(pane.id, conversation.status);
        modulo.refresh();
      }
      saveWhatChanged();
    }

    async function startOrAsk() {
      // Without a folder modulo would run Claude in the home folder.
      if (!options.folder && !options.session) return askFolder(true);
      return attempt(async () => {
        await start();
        // Another pane or an earlier helper had this conversation.
        if (options.session && !conversation.entries.length) await helper.send({ type: 'history', id: options.session });
      });
    }

    // Claude is asked too, or what was picked here before would be saved again over it.
    function takeOptions(changed) {
      const asked = Object.keys(SETTING_REQUESTS).filter((name) => changed[name] && changed[name] !== options[name]);
      const kept = Object.fromEntries(asked.map((name) => [name, options[name]]));
      Object.assign(options, changed, kept);
      asked.forEach((name) => change(SETTING_REQUESTS[name](changed[name])));
    }

    const helper = modulo.helpers.connect(pane.id, {
      onMessage(message) {
        if (message.type === 'sessions') {
          if (isCaughtUp && isAskingSession) offerSessions(message.sessions);
          return;
        }
        if (message.type === 'file') {
          view.takeFile(message);
          return;
        }
        // It may be a new helper, which follows no files yet.
        if (message.type === 'started' && isCaughtUp) view.askFilesAgain();
        conversation.take(message);
        askSettingsAfter(message);
        show();
      },
      onCaughtUp(isRunning) {
        isCaughtUp = true;
        // It can have died in the middle of a reply.
        if (!isRunning) conversation.stop();
        show();
        if (!isRunning) startOrAsk();
      },
      onExit() {
        conversation.end('The chat’s helper has ended. Your next message starts it again.');
        show();
      },
    });

    return {
      focus: view.focus,
      drop: view.drop,
      restyle: view.restyle,
      update(changed) {
        if (isAskingFolder && changed.folder) chooseFolder(changed.folder);
        else if (isAskingFolder) Object.assign(options, changed);
        else takeOptions(changed);
      },
      close() {
        statuses.delete(pane.id);
        views.delete(view);
        view.end();
      },
    };
  }

  return {
    type: {
      type: 'claude',
      title: () => 'Claude',
      status: ({ id }) => statuses.get(id) ?? null,
      split: { label: 'Claude', icon: 'bot', options: () => newChatOptions(modulo) },
      open,
    },
    end: () => views.forEach((view) => view.end()),
  };
}
