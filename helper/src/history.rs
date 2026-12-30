use std::env;
use std::fs::{self, File};
use std::io::{self, BufReader, ErrorKind};
use std::path::{Path, PathBuf};
use std::time::SystemTime;

use serde_json::{json, Value};

use crate::lines;

const SESSION_LIMIT: usize = 50;
const TITLE_LIMIT: usize = 80;
const FOLDER_NAME_LIMIT: usize = 200;

// What Claude Code itself adds, like the output of a slash command, starts with one of these.
const ADDED_TAGS: [&str; 7] = [
    "<command-",
    "<local-command-",
    "<bash-",
    "<task-notification",
    "<system-reminder",
    "<user-prompt-submit-hook",
    "<ide_",
];

struct Saved {
    path: PathBuf,
    modified: SystemTime,
}

// The sessions Claude saved for this folder, newest first.
pub fn sessions(folder: &Path) -> Vec<Value> {
    sessions_in(&saved_in(folder))
}

// What was said in one of them, without what its subagents said.
pub fn entries(folder: &Path, id: &str) -> io::Result<Vec<Value>> {
    entries_in(&saved_in(folder), id)
}

fn saved_in(folder: &Path) -> PathBuf {
    let settings = env::var_os("CLAUDE_CONFIG_DIR")
        .map(PathBuf::from)
        .unwrap_or_else(|| env::home_dir().unwrap_or_default().join(".claude"));
    settings.join("projects").join(folder_name(folder))
}

fn folder_name(folder: &Path) -> String {
    let path = folder.to_string_lossy();
    // Claude is JavaScript, so it counts and replaces UTF-16 units.
    let plain = |unit: u16| match u8::try_from(unit) {
        Ok(byte) if byte.is_ascii_alphanumeric() => byte.into(),
        _ => '-',
    };
    let name: String = path.encode_utf16().map(plain).collect();
    match name.get(..FOLDER_NAME_LIMIT) {
        Some(start) if name.len() > FOLDER_NAME_LIMIT => format!("{start}-{}", hash(&path)),
        _ => name,
    }
}

// The one Claude Code 2.1.352 ends long folder names with.
fn hash(text: &str) -> String {
    let sum = text.encode_utf16().fold(0i32, |sum, unit| {
        sum.wrapping_mul(31).wrapping_add(unit.into())
    });
    let mut rest = sum.unsigned_abs();
    let mut digits = vec![];
    loop {
        digits.extend(char::from_digit(rest % 36, 36));
        rest /= 36;
        if rest == 0 {
            return digits.iter().rev().collect();
        }
    }
}

fn sessions_in(saved: &Path) -> Vec<Value> {
    let files = fs::read_dir(saved).into_iter().flatten().flatten();
    let mut found: Vec<Saved> = files
        .map(|file| file.path())
        .filter(|path| path.extension().is_some_and(|kind| kind == "jsonl"))
        .filter_map(|path| {
            let modified = path.metadata().ok()?.modified().ok()?;
            Some(Saved { path, modified })
        })
        .collect();
    found.sort_by_key(|saved| std::cmp::Reverse(saved.modified));
    let described = found.iter().filter_map(|saved| {
        let id = saved.path.file_stem()?.to_str()?;
        Some(json!({ "id": id, "title": title(&saved.path)? }))
    });
    described.take(SESSION_LIMIT).collect()
}

fn entries_in(saved: &Path, id: &str) -> io::Result<Vec<Value>> {
    let is_id = |character: char| character.is_ascii_alphanumeric() || character == '-';
    if id.is_empty() || !id.chars().all(is_id) {
        return Err(io::Error::new(ErrorKind::InvalidInput, "not a session id"));
    }
    let file = File::open(saved.join(format!("{id}.jsonl")))?;
    let said = lines::read(BufReader::new(file)).filter(is_said);
    // The rest can hold whole files, and the page has no use for it.
    Ok(said
        .map(|entry| json!({ "type": entry["type"], "message": entry["message"] }))
        .collect())
}

fn is_said(entry: &Value) -> bool {
    (entry["type"] == "user" || entry["type"] == "assistant")
        && entry["isSidechain"] != true
        && entry["isMeta"] != true
        && entry["isCompactSummary"] != true
}

fn title(path: &Path) -> Option<String> {
    let entries = lines::read(BufReader::new(File::open(path).ok()?));
    entries
        .filter(|entry| entry["type"] == "user" && is_said(entry))
        .find_map(|entry| {
            let content = &entry["message"]["content"];
            let text = content.as_str().or_else(|| content[0]["text"].as_str())?;
            let is_added = ADDED_TAGS.iter().any(|tag| text.starts_with(tag));
            let is_typed = !text.trim().is_empty() && !is_added;
            is_typed.then(|| text.trim().chars().take(TITLE_LIMIT).collect())
        })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lists_and_reads_the_saved_sessions() {
        let saved = env::temp_dir().join(format!("better-claude-history-{}", std::process::id()));
        fs::create_dir_all(&saved).unwrap();
        let said = [
            json!({ "type": "user", "isMeta": true, "message": { "content": "caveat" } }),
            json!({ "type": "user", "message": { "content": "<command-name>/clear</command-name>" } }),
            json!({ "type": "user", "message": { "content": [{ "type": "text", "text": "<div> is off" }] } }),
            json!({ "type": "assistant", "isSidechain": true }),
            json!({ "type": "user", "isCompactSummary": true, "message": { "content": "so far" } }),
            json!({ "type": "assistant", "message": { "content": [] } }),
            json!({ "type": "mode" }),
        ];
        let text = said.map(|entry| entry.to_string()).join("\n");
        fs::write(saved.join("a-1.jsonl"), text).unwrap();
        fs::write(saved.join("empty.jsonl"), "").unwrap();
        fs::write(saved.join("notes.txt"), "").unwrap();

        assert_eq!(
            sessions_in(&saved),
            [json!({ "id": "a-1", "title": "<div> is off" })]
        );
        assert_eq!(entries_in(&saved, "a-1").unwrap().len(), 3);
        assert!(entries_in(&saved, "../a-1").is_err());
        assert!(entries_in(&saved, "none").is_err());
        assert!(sessions_in(&saved.join("none")).is_empty());
        fs::remove_dir_all(saved).unwrap();
    }

    #[test]
    fn a_folder_is_named_like_claude_names_it() {
        assert_eq!(
            folder_name(Path::new("/Users/me/my.app")),
            "-Users-me-my-app"
        );
    }

    #[test]
    fn a_long_folder_name_is_cut_and_hashed_like_claude_does() {
        let nested: String = (0..8)
            .map(|index| format!("/deep-folder-name-number-0{index}"))
            .collect();
        let folder = format!("/private/tmp/claude-501/s/230133924139/scratchpad/res{nested}");
        let name = folder_name(Path::new(&folder));
        assert!(name.ends_with("-number-04-deep-folder-fug0j6"), "{name}");
        assert_eq!(name.len(), 207);
    }
}
