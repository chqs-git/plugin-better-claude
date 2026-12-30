import { fileFrame } from '../fileFrame.js';
import { boardPage } from './page.js';
import { readSpec } from './spec.js';

const labelOf = ({ file, group, nodes }) => [file, group ?? (nodes && `${nodes.length} nodes`)].filter(Boolean).join(' · ');

export function boardBlock({ text }, tools) {
  const spec = readSpec(text);
  const label = labelOf(spec);
  return { label, ...fileFrame({ file: spec.file, title: `Board ${label}`, pageOf: (read) => boardPage(read, spec) }, tools) };
}
