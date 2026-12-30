// On top of the look the app gives every frame. `helper/src/chat/rules.md` describes these classes to Claude.
export const KIT_STYLE = `
* { box-sizing: border-box; }
body { margin: var(--space-m); overflow-wrap: anywhere; accent-color: var(--accent); }
h1, h2, h3 { margin: 0 0 var(--space-s); font: var(--font-large); font-weight: bold; }
p { margin: 0 0 var(--space-s); }
body > * + :is(form, table, p, .row, .grid, .card) { margin-top: var(--space-m); }
hr { border: none; border-top: var(--line) solid var(--divider); }

form { display: grid; gap: var(--space-m); max-width: 480px; }
label { display: grid; gap: var(--space-xs); }
label:has(> input:is([type=checkbox], [type=radio])) { display: flex; gap: var(--space-s); align-items: center; }
fieldset { display: grid; gap: var(--space-s); margin: 0; border: var(--line) solid var(--divider); border-radius: var(--radius); }
input:not([type=checkbox], [type=radio], [type=color]), select, textarea { width: 100%; }
input[type=range] { padding: 0; }
.value-row { display: flex; gap: var(--space-s); align-items: center; }
output { font-variant-numeric: tabular-nums; }
small, legend { color: var(--text-secondary); font: var(--font-small); }
small { white-space: nowrap; }

button { justify-self: start; }
button:hover { background: var(--row-hover); }
button[type=submit], button.primary { border-color: var(--accent); background: var(--accent); color: var(--stage); }
button:disabled { opacity: 0.6; }

table { width: 100%; border-collapse: collapse; }
th, td { padding: var(--space-xs) var(--space-s); border-bottom: var(--line) solid var(--divider); text-align: left; }
.num { text-align: right; font-variant-numeric: tabular-nums; }

.row { display: flex; flex-wrap: wrap; gap: var(--space-s); align-items: center; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: var(--space-s); }
.card { padding: var(--space-m); border-radius: var(--radius); background: var(--sidebar); }
.stat { display: grid; }
.stat b { font: var(--font-large); font-weight: bold; }
.stat span, .muted { color: var(--text-secondary); }
.badge { padding: 0 var(--space-xs); border-radius: var(--radius); background: var(--row-selected); font: var(--font-small); }
.ok { color: var(--good); }
.warn { color: var(--accent); }
.err { color: var(--bad); }
`;
