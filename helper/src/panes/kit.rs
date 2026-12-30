use std::env;
use std::ffi::OsString;
use std::fs::{self, DirBuilder};
use std::io;
use std::os::unix::fs::{symlink, DirBuilderExt};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{SystemTime, UNIX_EPOCH};

use super::modulo::Modulo;
use super::stand_in;

const CHAT: &str = "BETTER_CLAUDE_CHAT";
const FOLDER: &str = "BETTER_CLAUDE_FOLDER";
const MODULO: &str = "BETTER_CLAUDE_MODULO";

// What the programs of one chat need to open panes on its behalf.
#[derive(Clone)]
pub struct Kit {
    pub chat: String,
    pub modulo: Modulo,
    // Holds the stand-in for `modulo`, and the socket it reports to.
    pub folder: PathBuf,
}

impl Kit {
    pub fn create(chat: String, modulo: PathBuf) -> io::Result<Self> {
        // Not in the temporary folder, where macOS removes what was not used for three days.
        let home = env::home_dir().ok_or_else(|| io::Error::other("there is no home folder"))?;
        let since = SystemTime::now().duration_since(UNIX_EPOCH);
        let name = format!("{chat}-{}", since.unwrap_or_default().as_millis());
        let folder = home.join(".modulo/better-claude").join(name);
        DirBuilder::new()
            .recursive(true)
            .mode(0o700)
            .create(&folder)?;
        symlink(env::current_exe()?, folder.join(stand_in::NAME))?;
        Ok(Self {
            chat,
            modulo: Modulo { program: modulo },
            folder,
        })
    }

    // Whether a helper that started later looks after the panes of this chat.
    pub fn is_replaced(&self) -> bool {
        let started = |folder: &Path| -> Option<u128> {
            let (chat, started) = folder.file_name()?.to_str()?.rsplit_once('-')?;
            (chat == self.chat).then_some(started.parse().ok()?)
        };
        let folders = self.folder.parent().and_then(|all| fs::read_dir(all).ok());
        folders
            .into_iter()
            .flatten()
            .flatten()
            .any(|other| started(&other.path()) > started(&self.folder))
    }

    pub fn socket(&self) -> PathBuf {
        self.folder.join("socket")
    }

    pub fn give_to(&self, command: &mut Command) {
        command
            .env(CHAT, &self.chat)
            .env(FOLDER, &self.folder)
            .env(MODULO, &self.modulo.program);
    }

    pub fn given() -> io::Result<Self> {
        let read = |name: &str| {
            env::var_os(name).ok_or_else(|| io::Error::other(format!("{name} is not set")))
        };
        Ok(Self {
            chat: read(CHAT)?.to_string_lossy().into(),
            modulo: Modulo {
                program: read(MODULO)?.into(),
            },
            folder: read(FOLDER)?.into(),
        })
    }

    // With the stand-in before the real `modulo`.
    pub fn path(&self, path: OsString) -> OsString {
        let folders = std::iter::once(self.folder.clone()).chain(env::split_paths(&path));
        env::join_paths(folders).unwrap_or(path)
    }
}
