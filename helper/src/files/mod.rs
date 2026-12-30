mod allowed;
mod images;

use std::collections::HashMap;
use std::fs;
use std::io;
use std::path::Path;
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, SystemTime};

use serde_json::{json, Value};

use crate::lines;
use allowed::{is_board, Allowed};

const LOOK_EVERY: Duration = Duration::from_secs(1);

// The boards and images that the page shows. Each is sent when it is added, and again whenever it changes.
pub struct Files {
    open: Arc<Mutex<Open>>,
}

struct Open {
    allowed: Allowed,
    // By the name the page uses.
    shown: HashMap<String, Shown>,
}

// All that is written is kept in a log, which the page reads again, so nothing is sent twice.
#[derive(Default)]
struct Shown {
    sent: Option<Version>,
    // As of the last look, to wait until a file is no longer being written.
    seen: Option<Version>,
    images: Vec<String>,
    sent_images: HashMap<String, Version>,
}

#[derive(Clone, PartialEq)]
struct Version {
    modified: SystemTime,
    length: u64,
}

impl Version {
    fn of(path: &Path) -> io::Result<Self> {
        let about = path.metadata()?;
        Ok(Self {
            modified: about.modified()?,
            length: about.len(),
        })
    }
}

impl Files {
    pub fn follow(folder: &Path) -> Self {
        let open = Arc::new(Mutex::new(Open {
            allowed: Allowed::of_chat(folder),
            shown: HashMap::new(),
        }));
        let followed = open.clone();
        thread::spawn(move || loop {
            thread::sleep(LOOK_EVERY);
            followed.lock().unwrap().send_changed();
        });
        Self { open }
    }

    pub fn add(&self, file: &str) {
        let mut open = self.open.lock().unwrap();
        let Open { allowed, shown } = &mut *open;
        let one = shown.entry(file.into()).or_default();
        match one.read(allowed, file) {
            Ok(changed) => changed.iter().for_each(lines::write),
            Err(problem) => {
                // The page then only has the problem, so all is sent when the file is back.
                *one = Shown::default();
                lines::write(&json!({ "type": "file", "file": file, "problem": problem }));
            }
        }
    }

    // What nobody sees must not fill the log.
    pub fn drop(&self, file: &str) {
        self.open.lock().unwrap().shown.remove(file);
    }
}

impl Open {
    fn send_changed(&mut self) {
        for (file, shown) in &mut self.shown {
            if !shown.is_settled(&self.allowed, file) {
                continue;
            }
            // A file that cannot be read now may only be being replaced, so nothing is said about it.
            if let Ok(Some(changed)) = shown.read(&self.allowed, file) {
                lines::write(&changed);
            }
        }
    }
}

impl Shown {
    fn is_settled(&mut self, allowed: &Allowed, file: &str) -> bool {
        let path = allowed.find(file).ok();
        let now = path.and_then(|path| Version::of(&path).ok());
        let is_settled = now == self.seen;
        self.seen = now;
        is_settled
    }

    // What changed since the last time, or `None`.
    fn read(&mut self, allowed: &Allowed, file: &str) -> Result<Option<Value>, String> {
        let path = allowed.find(file)?;
        let unreadable = |error: io::Error| format!("could not read {file}: {error}");
        // Taken first, so a change during the reading is seen the next time.
        let version = Version::of(&path).map_err(unreadable)?;
        if self.sent.as_ref() == Some(&version) {
            let images = images::unsent(&path, &self.images, &mut self.sent_images);
            let changed = json!({ "type": "file", "file": file, "images": images });
            return Ok((!images.is_empty()).then_some(changed));
        }
        if version.length > images::SIZE_LIMIT {
            return Err(format!("{file} is too large to show"));
        }
        let mut message = json!({ "type": "file", "file": file });
        if is_board(&path) {
            let text = fs::read_to_string(&path).map_err(unreadable)?;
            self.images = images::named_in(&text);
            message["images"] = images::unsent(&path, &self.images, &mut self.sent_images).into();
            message["text"] = text.into();
        } else {
            message["data"] = images::base64(&fs::read(&path).map_err(unreadable)?).into();
        }
        self.sent = Some(version);
        Ok(Some(message))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_image_is_sent_once_and_only_from_the_folder_of_the_board() {
        let root = std::env::temp_dir().join(format!("better-claude-files-{}", std::process::id()));
        fs::create_dir_all(root.join("chat/images")).unwrap();
        fs::write(root.join("secret.png"), "secret").unwrap();
        fs::write(root.join("chat/images/a b.png"), "one").unwrap();
        let canvas = json!({ "nodes": [
            { "type": "file", "file": "images/a b.png" },
            { "type": "file", "file": "../secret.png" },
            { "type": "file", "file": "notes.md" },
        ] });
        fs::write(root.join("chat/x.canvas"), canvas.to_string()).unwrap();
        let allowed = Allowed::of_chat(&root.join("chat"));
        let mut board = Shown::default();

        let first = board.read(&allowed, "x.canvas").unwrap().unwrap();
        assert_eq!(first["images"], json!({ "images/a b.png": "b25l" }));
        assert_eq!(board.read(&allowed, "x.canvas"), Ok(None));
        fs::write(root.join("chat/x.canvas"), format!("{canvas} ")).unwrap();
        let second = board.read(&allowed, "x.canvas").unwrap().unwrap();
        assert_eq!(second["images"], json!({}));

        fs::write(root.join("chat/images/a b.png"), "other").unwrap();
        let third = board.read(&allowed, "x.canvas").unwrap().unwrap();
        assert_eq!(third["images"], json!({ "images/a b.png": "b3RoZXI=" }));
        assert!(third["text"].is_null());

        let image = Shown::default().read(&allowed, "images/a b.png");
        assert_eq!(image.unwrap().unwrap()["data"], "b3RoZXI=");
        fs::remove_dir_all(root).unwrap();
    }
}
