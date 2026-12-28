# plugin-better-claude

A plugin for [modulo](https://github.com/chqs-git/modulo-app) that will add Claude chats as panes. It
is a frontend on the `claude` command line tool: Claude Code still runs the agent loop.

Early days: today it holds only the skeleton of its background helper, the program that will keep a
chat going while the app is closed. It cannot be loaded into modulo yet.

## Run

You need [Rust](https://rustup.rs) 1.95 or newer.

```sh
cargo run -- --version
```

## Test

```sh
cargo test
```

CI runs the tests on every pull request and on `main`, along with `cargo fmt --check` and
`cargo clippy --all-targets -- -D warnings`.

## Layout

- `helper/`: the background helper, in Rust.
