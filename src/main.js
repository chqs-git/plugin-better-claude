import { chatPane, newChatOptions } from './chat/pane.js';

export function activate(modulo) {
  modulo.panes.register(chatPane(modulo));
  modulo.commands.register({
    id: 'better-claude.new',
    title: 'New Claude chat',
    keywords: 'agent conversation',
    run: () => modulo.panes.open({ type: 'claude', options: newChatOptions(modulo) }),
  });
}
