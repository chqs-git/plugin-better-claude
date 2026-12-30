const ACCENTS = ['blue', 'green', 'yellow', 'magenta', 'cyan', 'red'];
const TINT = 0.25;

const channels = (color) => [1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16));

// Colours are `#rrggbb` here, since mermaid calculates with them and cannot read the tokens itself.
export function mix(color, over, part) {
  const under = channels(over);
  const mixed = channels(color).map((channel, at) => Math.round(channel * part + under[at] * (1 - part)));
  return `#${mixed.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
}

const isDark = (color) => channels(color).reduce((sum, channel) => sum + channel, 0) < 3 * 128;

export function themePalette() {
  const style = getComputedStyle(document.documentElement);
  const token = (name) => style.getPropertyValue(`--${name}`).trim();
  return {
    background: token('stage'),
    text: token('text'),
    line: token('text-secondary'),
    accents: ACCENTS.map((color) => token(`ansi-${color}`)),
  };
}

// A Quadro theme: background, primary, secondary, tertiary, text, and more accents.
export function boardPalette(colors) {
  const [background, primary, , tertiary, text, ...more] = colors.map((color) => color.slice(0, 7));
  return { background, text, line: primary, accents: [primary, tertiary, ...more] };
}

export function mermaidVariables({ background, text, line, accents }) {
  const accent = (index) => accents[index % accents.length];
  const tint = (index) => mix(accent(index), background, TINT);
  const sections = Array.from({ length: 12 }, (_, index) => [
    [`cScale${index}`, tint(index)],
    [`cScaleLabel${index}`, text],
    [`cScalePeer${index}`, accent(index)],
    [`git${index}`, accent(index)],
    [`gitBranchLabel${index}`, background],
    [`fillType${index}`, tint(index)],
    [`pie${index + 1}`, tint(index)],
  ]);
  return {
    darkMode: isDark(background),
    background,
    textColor: text,
    lineColor: line,
    primaryColor: tint(0),
    primaryBorderColor: accent(0),
    primaryTextColor: text,
    secondaryColor: tint(1),
    secondaryBorderColor: accent(1),
    secondaryTextColor: text,
    tertiaryColor: tint(2),
    tertiaryBorderColor: accent(2),
    tertiaryTextColor: text,
    noteBkgColor: tint(2),
    noteTextColor: text,
    noteBorderColor: accent(2),
    ...Object.fromEntries(sections.flat()),
  };
}
