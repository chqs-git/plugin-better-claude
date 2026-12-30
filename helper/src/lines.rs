use std::io::{self, BufRead, Write};

use serde_json::Value;

// Lines that are not JSON are skipped, and stderr says so.
pub fn read(reader: impl BufRead) -> impl Iterator<Item = Value> {
    reader
        .split(b'\n')
        .map_while(Result::ok)
        .filter_map(|line| {
            let parsed = serde_json::from_slice(&line)
                .or_else(|_| serde_json::from_slice(&without_lone_surrogates(&line)));
            parsed
                .inspect_err(|error| eprintln!("skipped a line that is not JSON: {error}"))
                .ok()
        })
}

// JavaScript writes half an emoji as a lone `\ud83d`, which serde_json refuses.
fn without_lone_surrogates(line: &[u8]) -> Vec<u8> {
    let mut whole = Vec::with_capacity(line.len());
    let mut rest = line;
    while let Some(&first) = rest.first() {
        let is_pair = matches!(escaped_unit(rest), Some(0xd800..=0xdbff))
            && matches!(escaped_unit(&rest[6..]), Some(0xdc00..=0xdfff));
        let length = match escaped_unit(rest) {
            Some(_) if is_pair => 12,
            Some(0xd800..=0xdfff) => {
                whole.extend(br"\ufffd");
                rest = &rest[6..];
                continue;
            }
            // Both bytes of an escape, so that `\\` does not start another one.
            _ if first == b'\\' => rest.len().min(2),
            _ => 1,
        };
        whole.extend(&rest[..length]);
        rest = &rest[length..];
    }
    whole
}

fn escaped_unit(text: &[u8]) -> Option<u16> {
    let digits = text.strip_prefix(br"\u")?.get(..4)?;
    u16::from_str_radix(std::str::from_utf8(digits).ok()?, 16).ok()
}

// Sends a message to the page.
pub fn write(message: &Value) {
    let mut out = io::stdout().lock();
    let _ = writeln!(out, "{message}").and_then(|()| out.flush());
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn half_an_emoji_does_not_lose_its_line() {
        let text = br#"{"a":"x\ud83d","b":"\ud83d\ude00","c":"\\ud83d","d":"\ude00\u0041"}
not json
{}"#;
        let read: Vec<Value> = read(&text[..]).collect();
        assert_eq!(read.len(), 2);
        assert_eq!(read[0]["a"], "x\u{fffd}");
        assert_eq!(read[0]["b"], "\u{1f600}");
        assert_eq!(read[0]["c"], r"\ud83d");
        assert_eq!(read[0]["d"], "\u{fffd}A");
    }
}
