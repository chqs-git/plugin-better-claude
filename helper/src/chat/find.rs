use std::env;
use std::ffi::OsString;
use std::fs;
use std::path::PathBuf;
use std::process::Command;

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
    programs("claude", folders()).next()
}

pub fn modulo() -> Option<PathBuf> {
    let home = env::home_dir().unwrap_or_default();
    let bundles = ["/Applications".into(), home.join("Applications")];
    let bundles = bundles.map(|folder| folder.join("modulo.app/Contents/MacOS"));
    let own = env::current_exe().and_then(fs::canonicalize).ok();
    // A stand-in of another chat would call itself forever.
    let installed = programs("modulo", folders().into_iter().chain(bundles));
    // Another copy may be too old for this app, or not be modulo at all.
    let named = env::var_os("MODULO_PROGRAM").map(PathBuf::from);
    named
        .or_else(running_modulo)
        .into_iter()
        .chain(installed)
        .find(|program| fs::canonicalize(program).ok() != own)
}

// The app is open when it starts a chat, wherever it was built or installed.
fn running_modulo() -> Option<PathBuf> {
    let listed = Command::new("/usr/sbin/lsof")
        .args(["-a", "-c", "modulo", "-d", "txt", "-Fn"])
        .output()
        .ok()?;
    program_in(&String::from_utf8_lossy(&listed.stdout)).filter(|program| program.is_file())
}

fn program_in(listed: &str) -> Option<PathBuf> {
    let mut paths = listed.lines().filter_map(|line| line.strip_prefix('n'));
    paths.find(|path| path.ends_with("/modulo")).map(Into::into)
}

fn programs(
    name: &'static str,
    folders: impl IntoIterator<Item = PathBuf>,
) -> impl Iterator<Item = PathBuf> {
    folders
        .into_iter()
        .filter(|folder| folder.is_absolute())
        .map(move |folder| folder.join(name))
        .filter(|program| program.is_file())
}

// What Claude itself starts, like `node` or `npx`, is often in the same folders.
pub fn path() -> OsString {
    env::join_paths(folders()).unwrap_or_else(|_| env::var_os("PATH").unwrap_or_default())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_running_app_is_found_among_the_files_it_has_open() {
        let listed = "p42\nftxt\nn/usr/lib/dyld\nftxt\nn/work/my app/target/debug/modulo\n";
        let program = Some("/work/my app/target/debug/modulo".into());
        assert_eq!(program_in(listed), program);
        assert_eq!(program_in("p42\nftxt\nn/bin/better-claude-helper\n"), None);
    }
}
