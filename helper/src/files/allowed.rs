use std::env;
use std::path::{Component, Path, PathBuf};

use super::images;

// Where a board or an image may be: what a reply names must not show any other file.
pub struct Allowed {
    folder: PathBuf,
    home: PathBuf,
}

impl Allowed {
    pub fn of_chat(folder: &Path) -> Self {
        Self {
            folder: folder.into(),
            home: env::home_dir().unwrap_or_default(),
        }
    }

    pub fn find(&self, file: &str) -> Result<PathBuf, String> {
        let named = match file.strip_prefix("~/") {
            Some(rest) => self.home.join(rest),
            None => self.folder.join(file),
        };
        // Without links and `..`, which could lead out of the folders.
        let path = named
            .canonicalize()
            .map_err(|error| format!("could not read {file}: {error}"))?;
        let is_shown = is_board(&path) || images::is_image(&path);
        if !is_shown || !path.is_file() {
            return Err(format!("{file} is not a .canvas file or an image"));
        }
        let folders = [&self.folder, &self.home.join("extboard")];
        let is_inside = folders
            .iter()
            .filter_map(|folder| folder.canonicalize().ok())
            .any(|folder| path.starts_with(folder));
        match is_inside || is_in_scratchpad(&path) {
            true => Ok(path),
            false => Err(format!(
                "{file} is outside ~/extboard, the chat's folder and its scratchpad"
            )),
        }
    }
}

pub fn is_board(path: &Path) -> bool {
    path.extension().is_some_and(|kind| kind == "canvas")
}

fn is_in_scratchpad(path: &Path) -> bool {
    let inside = path
        .strip_prefix("/private/tmp")
        .or_else(|_| path.strip_prefix("/tmp"));
    let Ok(inside) = inside else {
        return false;
    };
    let mut parts = inside.components().map(Component::as_os_str);
    let is_claudes = parts
        .next()
        .is_some_and(|part| part.to_string_lossy().starts_with("claude-"));
    is_claudes && parts.any(|part| part == "scratchpad")
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::os::unix::fs::symlink;

    use super::*;

    #[test]
    fn a_board_is_found_only_in_the_allowed_folders() {
        let root = env::temp_dir().join(format!("better-claude-allowed-{}", std::process::id()));
        for folder in ["chat", "home/extboard", "home/private"] {
            fs::create_dir_all(root.join(folder)).unwrap();
            fs::write(root.join(folder).join("x.canvas"), "{}").unwrap();
        }
        fs::write(root.join("chat/notes.md"), "").unwrap();
        symlink(root.join("home/private"), root.join("chat/link")).unwrap();
        let allowed = Allowed {
            folder: root.join("chat"),
            home: root.join("home"),
        };

        assert!(allowed.find("x.canvas").is_ok());
        assert!(allowed.find("~/extboard/x.canvas").is_ok());
        let outside = root.join("home/private/x.canvas");
        for file in [
            "~/private/x.canvas",
            "link/x.canvas",
            "../home/private/x.canvas",
            outside.to_str().unwrap(),
        ] {
            let problem = allowed.find(file).unwrap_err();
            assert!(problem.contains("is outside"), "{problem}");
        }
        assert!(allowed
            .find("notes.md")
            .unwrap_err()
            .contains("not a .canvas"));
        assert!(allowed.find("none.canvas").is_err());
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn a_scratchpad_is_one_of_claudes() {
        assert!(is_in_scratchpad(Path::new(
            "/private/tmp/claude-501/s/1/scratchpad/x.canvas"
        )));
        assert!(!is_in_scratchpad(Path::new("/tmp/claude-501/s/x.canvas")));
        assert!(!is_in_scratchpad(Path::new(
            "/tmp/other/scratchpad/x.canvas"
        )));
        assert!(!is_in_scratchpad(Path::new("/work/claude-1/scratchpad/x")));
    }
}
