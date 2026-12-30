import { chatPanes, newChatOptions } from './chat/pane.js';

export function activate(modulo) {
  const chats = chatPanes(modulo);
  modulo.panes.register(chats.type);
  modulo.commands.register({
    id: 'better-claude.new',
    title: 'New Claude chat',
    keywords: 'agent conversation',
    run: () => modulo.panes.open({ type: 'claude', options: newChatOptions(modulo) }),
  });
  return chats.end;
}
