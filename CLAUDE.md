# plugin-better-claude

A modulo plugin for Claude chats. Its background helper is in Rust, in `helper/`. `README.md` says how
to run and test it.

## Code rules

### Comments

Readable code, not narrated code. Reach for a better name or a smaller function before a comment.

A comment block is never more than two lines. Most are one line, and most code has none. Comment only
what the code cannot say: a why, a gotcha, a constraint from outside the file. Never restate the line
below, write a design essay or defend a choice. A chattier style elsewhere in the file is not
permission to write more.

### Named fields

Structs always have named fields. No tuple structs, no `.0`/`.1` access, and no tuples hidden inside a
field: `Option<(PaneId, Rect)>` becomes a small named struct.
