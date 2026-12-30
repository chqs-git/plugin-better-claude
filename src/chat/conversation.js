import { blocksOf, commandOutputOf, imagesOf, resultText, textOf, typedText } from './content.js';

const isSubagent = (event) => Boolean(event.parent_tool_use_id);

const VERBS = { text: 'Writing', thinking: 'Thinking', tool_use: 'Preparing' };

// What the helper's messages add up to, live or replayed. An entry that changes is replaced by a new object.
// `session` is undefined until one is known, and null when the saved one must not be resumed.
export function createConversation() {
  let lastId = 0;
  // The requests Claude has not answered yet: it can refuse a setting.
  const asked = new Map();
  const conversation = {
    entries: [],
    // Kept when the conversation is cleared, for going back to earlier messages.
    sent: [],
    live: '',
    session: undefined,
    status: null,
    activity: null,
    // What Claude waits for, the oldest first.
    approvals: [],
    // The ones Claude opened.
    panes: [],
    settings: {},
    // The settings the user chose, to start with the next time.
    picked: {},
    models: [],
    commands: [],
  };

  // A replay counts the same, so an id finds the same entry after a restart.
  function add(entry) {
    lastId += 1;
    conversation.entries.push({ id: lastId, ...entry });
  }

  const note = (text) => text && add({ type: 'note', text });

  function changeTools(isMeant, change) {
    conversation.entries = conversation.entries.map((entry) => (
      entry.type === 'tool' && isMeant(entry) ? { ...entry, ...change(entry) } : entry));
  }

  function clear() {
    conversation.entries = [];
    conversation.live = '';
  }

  function forgetApproval(requestId) {
    conversation.approvals = conversation.approvals.filter(({ id }) => id !== requestId);
  }

  function stopWriting() {
    conversation.live = '';
    conversation.approvals = [];
    changeTools(({ state }) => state === 'running', () => ({ state: 'failed' }));
  }

  function addUser(text, images) {
    if (text) conversation.sent.push(text);
    if (text || images.length) add({ type: 'user', text, images });
  }

  function addReply(content) {
    for (const block of blocksOf(content)) {
      if (block.type === 'text' && block.text) add({ type: 'text', text: block.text });
      if (block.type === 'thinking' && block.thinking) add({ type: 'thinking', text: block.thinking });
      if (block.type === 'tool_use') add({ type: 'tool', toolId: block.id, name: block.name, input: block.input ?? {}, state: 'running' });
    }
  }

  function addResults(content) {
    const results = new Map(blocksOf(content).filter(({ type }) => type === 'tool_result').map((block) => [block.tool_use_id, block]));
    if (!results.size) return false;
    changeTools(({ toolId }) => results.has(toolId), ({ toolId }) => {
      const { is_error: isError, content: result } = results.get(toolId);
      return { state: isError ? 'failed' : 'done', result: resultText(result) };
    });
    return true;
  }

  const addOutput = (content) => note(commandOutputOf(textOf(content)));

  function setVerb(verb) {
    if (conversation.activity) conversation.activity = { ...conversation.activity, verb };
  }

  function noteMode(mode) {
    if (!mode) return;
    conversation.settings = { ...conversation.settings, mode };
    if (conversation.picked.mode) conversation.picked = { ...conversation.picked, mode };
  }

  function notePicked({ subtype, model, mode, settings }) {
    const { picked } = conversation;
    if (subtype === 'set_model') conversation.picked = { ...picked, model };
    if (subtype === 'set_permission_mode') conversation.picked = { ...picked, mode };
    if (subtype === 'apply_flag_settings' && settings?.effortLevel) conversation.picked = { ...picked, effort: settings.effortLevel };
  }

  const takers = {
    started: stopWriting,
    page_input({ message }) {
      if (message.type === 'user') addUser(textOf(message.message.content), imagesOf(message.message.content));
      if (message.type === 'control_request') asked.set(message.request_id, message.request);
      if (message.type === 'control_response') forgetApproval(message.response.request_id);
    },
    history({ id, entries }) {
      clear();
      for (const { type, message } of entries) {
        if (type === 'assistant') addReply(message.content);
        else if (!addResults(message.content)) {
          addUser(typedText(textOf(message.content)), imagesOf(message.content));
          addOutput(message.content);
        }
      }
      stopWriting();
      conversation.session = id;
    },
    stream_event({ event, ...about }) {
      if (isSubagent(about)) return;
      if (event.type === 'message_start') conversation.live = '';
      if (event.type === 'content_block_start') {
        const { type, name } = event.content_block;
        setVerb(name ? `${VERBS.tool_use} ${name}` : VERBS[type] ?? 'Working');
      }
      if (event.type === 'message_delta' && conversation.activity) {
        conversation.activity = { ...conversation.activity, tokens: conversation.activity.tokens + (event.usage?.output_tokens ?? 0) };
      }
      if (event.delta?.type === 'text_delta') conversation.live += event.delta.text;
    },
    assistant(event) {
      if (isSubagent(event)) return;
      conversation.session = event.session_id;
      const { content } = event.message;
      if (textOf(content)) conversation.live = '';
      addReply(content);
      const tool = blocksOf(content).findLast(({ type }) => type === 'tool_use');
      if (tool) setVerb(`Running ${tool.name}`);
    },
    user(event) {
      if (isSubagent(event)) return;
      if (addResults(event.message.content)) setVerb('Thinking');
      else addOutput(event.message.content);
    },
    system({ subtype, status, model, slash_commands: names }) {
      if (subtype === 'init') {
        conversation.settings = { ...conversation.settings, model };
        if (!conversation.commands.length) conversation.commands = (names ?? []).map((name) => ({ name }));
      }
      if (subtype === 'status' && status === 'compacting') setVerb('Compacting');
      if (subtype === 'compact_boundary') note('The conversation was compacted.');
    },
    control_request({ request_id: id, request }) {
      if (request.subtype !== 'can_use_tool') return;
      conversation.approvals = [...conversation.approvals, {
        id,
        tool: request.tool_name,
        name: request.display_name ?? request.tool_name,
        input: request.input,
        suggestions: request.suppress_always_allow_rule ? [] : request.permission_suggestions ?? [],
        // One stray key must not approve it.
        needsCare: Boolean(request.default_to_no),
        reason: request.decision_reason,
        offersAuto: Boolean(request.auto_mode_offered),
        isSubagent: Boolean(request.agent_id),
      }];
    },
    control_cancel_request: ({ request_id: id }) => forgetApproval(id),
    control_response({ response }) {
      const request = asked.get(response.request_id);
      asked.delete(response.request_id);
      if (response.subtype === 'error') note(response.error);
      else if (request) notePicked(request);
      const { applied, models, commands, mode, current_permission_mode: startMode } = response.response ?? {};
      if (applied) conversation.settings = { ...conversation.settings, model: applied.model, effort: applied.effort };
      if (models) conversation.models = models;
      if (commands) conversation.commands = commands;
      // The mode Claude starts with is not one that was chosen.
      if (startMode) conversation.settings = { ...conversation.settings, mode: startMode };
      noteMode(mode);
    },
    conversation_reset() {
      clear();
      conversation.session = null;
    },
    result({ is_error: isError, result, errors, startup_failure_reason: reason }) {
      conversation.live = '';
      if (reason === 'resume_target_not_found') conversation.session = null;
      if (isError) note(result || errors?.join('\n') || 'The reply was not finished');
    },
    status({ state, since, message }) {
      conversation.status = { state, since, message };
      const { activity } = conversation;
      if (state === 'working') conversation.activity = { tokens: 0, since, ...activity, verb: 'Thinking' };
      else if (state === 'blocked') conversation.activity = { tokens: 0, since, ...activity, verb: 'Waiting for you' };
      else conversation.activity = null;
    },
    pane({ type, ...pane }) {
      conversation.panes = [...conversation.panes.filter(({ id }) => id !== pane.id), pane];
    },
    failed: ({ message }) => note(message),
    exited() {
      stopWriting();
      note('Claude has ended. Your next message starts it again.');
    },
  };

  conversation.take = (message) => {
    if (!Object.hasOwn(takers, message.type)) return;
    takers[message.type](message);
    if (!isSubagent(message)) noteMode(message.permissionMode);
  };
  // Not in the helper's log, so it must not count.
  conversation.note = (text) => conversation.entries.push({ id: null, type: 'note', text });
  conversation.stop = () => {
    stopWriting();
    conversation.status = null;
    conversation.activity = null;
  };
  conversation.end = (text) => {
    conversation.stop();
    conversation.note(text);
  };
  return conversation;
}
