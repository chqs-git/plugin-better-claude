const isSubagent = (event) => Boolean(event.parent_tool_use_id);

function textOf(content) {
  if (typeof content === 'string') return content;
  return content.filter(({ type }) => type === 'text').map(({ text }) => text).join('\n');
}

// What the helper's messages add up to, live or replayed.
// `session` is undefined until one is known, and null when the saved one must not be resumed.
export function createConversation() {
  const entries = [];
  const add = (from, text) => text && entries.push({ from, text });
  const conversation = { entries, live: '', session: undefined, status: null };

  const end = (text) => {
    conversation.live = '';
    add('note', text);
  };

  const takers = {
    started() {
      conversation.live = '';
    },
    page_input({ message }) {
      if (message.type === 'user') add('user', textOf(message.message.content));
    },
    stream_event(event) {
      if (isSubagent(event)) return;
      if (event.event.type === 'message_start') conversation.live = '';
      if (event.event.delta?.type === 'text_delta') conversation.live += event.event.delta.text;
    },
    assistant(event) {
      if (isSubagent(event)) return;
      conversation.session = event.session_id;
      const text = textOf(event.message.content);
      if (text) conversation.live = '';
      add('claude', text);
    },
    control_request({ request }) {
      if (request.subtype === 'can_use_tool') add('note', `Claude waits for your approval to use ${request.tool_name}. This pane cannot answer that yet.`);
    },
    conversation_reset() {
      conversation.session = null;
    },
    result({ is_error: isError, result, errors, startup_failure_reason: reason }) {
      conversation.live = '';
      if (reason === 'resume_target_not_found') conversation.session = null;
      if (isError) add('note', result || errors?.join('\n') || 'The reply was not finished');
    },
    status({ state, since, message }) {
      conversation.status = { state, since, message };
    },
    failed: ({ message }) => add('note', message),
    exited: () => end('Claude has ended. Your next message starts it again.'),
  };

  conversation.take = (message) => takers[message.type]?.(message);
  conversation.note = (text) => add('note', text);
  conversation.end = end;
  return conversation;
}
