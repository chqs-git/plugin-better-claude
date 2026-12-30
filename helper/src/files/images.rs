use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};

use serde_json::{json, Map, Value};

use super::Version;

const KINDS: [&str; 7] = ["png", "jpg", "jpeg", "gif", "webp", "svg", "avif"];
pub const SIZE_LIMIT: u64 = 16 << 20;
const DIGITS: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

// The images on a board, by the names it uses.
pub fn named_in(text: &str) -> Vec<String> {
    let canvas: Value = serde_json::from_str(text).unwrap_or_default();
    let nodes = canvas["nodes"].as_array().into_iter().flatten();
    nodes
        .filter(|node| node["type"] == "file")
        .filter_map(|node| node["file"].as_str().map(String::from))
        .collect()
}

// Those of them that changed since they were last sent, in base64.
pub fn unsent(
    board: &Path,
    files: &[String],
    sent: &mut HashMap<String, Version>,
) -> Map<String, Value> {
    let mut images = Map::new();
    for file in files {
        let Some(path) = find(board, file) else {
            continue;
        };
        let Ok(version) = Version::of(&path) else {
            continue;
        };
        if version.length > SIZE_LIMIT || sent.get(file) == Some(&version) {
            continue;
        }
        if let Ok(bytes) = fs::read(path) {
            images.insert(file.clone(), json!(base64(&bytes)));
            sent.insert(file.clone(), version);
        }
    }
    images
}

pub fn is_image(path: &Path) -> bool {
    let kind = path.extension().unwrap_or_default().to_string_lossy();
    KINDS.contains(&kind.to_lowercase().as_str())
}

fn find(board: &Path, file: &str) -> Option<PathBuf> {
    let folder = board.parent()?;
    let path = folder
        .join(file.trim_start_matches('/'))
        .canonicalize()
        .ok()?;
    (is_image(&path) && path.is_file() && path.starts_with(folder)).then_some(path)
}

pub fn base64(bytes: &[u8]) -> String {
    let mut text = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let byte = |at: usize| u32::from(chunk.get(at).copied().unwrap_or(0));
        let group = byte(0) << 16 | byte(1) << 8 | byte(2);
        for place in 0..4 {
            let digit = DIGITS[(group >> (18 - 6 * place)) as usize & 63];
            text.push(if place > chunk.len() {
                '='
            } else {
                digit.into()
            });
        }
    }
    text
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    pub fn base64_is_padded() {
        assert_eq!(base64(b""), "");
        assert_eq!(base64(b"f"), "Zg==");
        assert_eq!(base64(b"fo"), "Zm8=");
        assert_eq!(base64(b"foo\xff\xfe"), "Zm9v//4=");
    }
}
