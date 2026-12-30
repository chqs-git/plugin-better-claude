const FIELD = /^\s*(file|group|nodes)\s*:\s*(.+?)\s*$/;

export function readSpec(text) {
  const lines = text.split('\n').map((line) => FIELD.exec(line)).filter(Boolean);
  const { file, group, nodes } = Object.fromEntries(lines.map(([, name, value]) => [name, value]));
  if (!file) throw new Error('A board block needs a “file:” line.');
  return { file, group, nodes: nodes?.split(',').map((id) => id.trim()) };
}

// The block names a group by its label, and the renderer by its id.
export function cropOf({ nodes = [] }, spec) {
  if (spec.group) {
    const group = nodes.find(({ type, label }) => type === 'group' && label === spec.group);
    if (!group) throw new Error(`There is no group “${spec.group}” in ${spec.file}.`);
    return { group: group.id };
  }
  return spec.nodes ? { nodes: spec.nodes } : {};
}
