// What is inside the messages of Claude's protocol.
const ADDED = /^<(?:command-|local-command-|bash-|task-notification|system-reminder|user-prompt-submit-hook|ide_)/;
const COMMAND = /<command-name>\/?(.*?)<\/command-name>/s;
const COMMAND_ARGUMENTS = /<command-args>(.*?)<\/command-args>/s;
const COMMAND_OUTPUT = /^<local-command-stdout>(.*?)<\/local-command-stdout>/s;

export const blocksOf = (content) => (typeof content === 'string' ? [{ type: 'text', text: content }] : content ?? []);

export const textOf = (content) => blocksOf(content).filter(({ type }) => type === 'text').map(({ text }) => text).join('\n');

export const imagesOf = (content) => blocksOf(content)
  .filter(({ type, source }) => type === 'image' && source?.type === 'base64')
  .map(({ source }) => source);

export const commandOutputOf = (text) => COMMAND_OUTPUT.exec(text)?.[1].trim();

// Claude Code saves its own additions as if the user said them, and they start with a tag of its own.
export function typedText(text) {
  if (!ADDED.test(text)) return text;
  const command = COMMAND.exec(text)?.[1];
  return command ? `/${command} ${COMMAND_ARGUMENTS.exec(text)?.[1] ?? ''}`.trim() : '';
}

export function resultText(content) {
  const parts = blocksOf(content).map(({ type, text }) => text ?? `[${type}]`);
  return parts.join('\n').trimEnd();
}
