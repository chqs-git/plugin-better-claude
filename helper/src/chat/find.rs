use std::env;
use std::ffi::OsString;
use std::path::PathBuf;

pub const MISSING: &str = "Claude Code is not installed. See https://code.claude.com/docs/en/setup";

// An app opened from Finder has a short PATH, without the folders Claude is usually in.
fn folders() -> Vec<PathBuf> {
    let path = env::var_os("PATH").unwrap_or_default();
    let home = env::home_dir().unwrap_or_default();
    let usual = [
        home.join(".local/bin"),
        home.join(".claude/local"),
        "/opt/homebrew/bin".into(),
        "/usr/local/bin".into(),
        home.join(".npm-global/bin"),
    ];
    env::split_paths(&path).chain(usual).collect()
}

pub fn claude() -> Option<PathBuf> {
    folders()
        .into_iter()
        .filter(|folder| folder.is_absolute())
        .map(|folder| folder.join("claude"))
        .find(|program| program.is_file())
}

// What Claude itself starts, like `node` or `npx`, is often in the same folders.
pub fn path() -> OsString {
    env::join_paths(folders()).unwrap_or_else(|_| env::var_os("PATH").unwrap_or_default())
}
