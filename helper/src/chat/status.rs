use std::collections::HashSet;
use std::io::{self, Write};
use std::time::{SystemTime, UNIX_EPOCH};

use serde_json::{json, Value};

use crate::lines;

const MESSAGE_LIMIT: usize = 120;

#[derive(Default)]
pub struct Status {
    is_working: bool,
    is_interrupted: bool,
    // The last one reported.
    state: &'static str,
    waiting: HashSet<String>,
}

impl Status {
    pub fn report_idle(&mut self) {
        self.report("idle", None, "");
    }

    pub fn note_page(&mut self, message: &Value) {
        match message["type"].as_str() {
            Some("user") => {
                self.is_working = true;
                self.is_interrupted = false;
                if self.waiting.is_empty() {
                    self.report("working", None, prompt_of(message));
                }
            }
            Some("control_response") => {
                self.stop_waiting(&message["response"]["request_id"]);
            }
            Some("control_request") if message["request"]["subtype"] == "interrupt" => {
                self.is_interrupted = self.is_working;
            }
            _ => {}
        }
    }

    pub fn note_claude(&mut self, event: &Value) {
        match event["type"].as_str() {
            Some("control_request") if event["request"]["subtype"] == "can_use_tool" => {
                self.waiting
                    .extend(event["request_id"].as_str().map(String::from));
                let tool = event["request"]["tool_name"].as_str().unwrap_or("a tool");
                let kind = match tool {
                    "AskUserQuestion" => "question",
                    _ => "permission",
                };
                self.report("blocked", Some(kind), tool);
            }
            // Claude no longer needs the answer, as after an interrupt.
            Some("control_cancel_request") => self.stop_waiting(&event["request_id"]),
            // A message sent during a reply gets a turn of its own after the result.
            Some("system") if event["status"] == "requesting" && !self.is_working => {
                self.is_working = true;
                self.report("working", None, "");
            }
            Some("result") => {
                let state = match event["is_error"] == true {
                    true if self.is_interrupted => "idle",
                    true => "error",
                    false => "done",
                };
                *self = Self::default();
                self.report(state, None, event["result"].as_str().unwrap_or_default());
            }
            _ => {}
        }
    }

    pub fn note_exit(&mut self) {
        let state = if self.is_working { "error" } else { "idle" };
        let is_told = self.state == "error";
        *self = Self::default();
        match is_told {
            true => self.state = "error",
            false => self.report(state, None, "Claude has ended"),
        }
    }

    fn stop_waiting(&mut self, id: &Value) {
        let was_waiting = id.as_str().is_some_and(|id| self.waiting.remove(id));
        if was_waiting && self.waiting.is_empty() {
            self.report("working", None, "");
        }
    }

    fn report(&mut self, state: &'static str, kind: Option<&str>, message: &str) {
        self.state = state;
        report(state, kind, message);
    }
}

fn prompt_of(message: &Value) -> &str {
    let content = &message["message"]["content"];
    let mut blocks = content.as_array().into_iter().flatten();
    content
        .as_str()
        .or_else(|| blocks.find_map(|block| block["text"].as_str()))
        .unwrap_or_default()
}

// The page draws its dot from the message, and herdr-core learns it from the terminal.
fn report(state: &str, kind: Option<&str>, message: &str) {
    let message = shorten(message);
    let since = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |time| time.as_millis() as u64);
    lines::write(&json!({
        "type": "status", "state": state, "kind": kind, "message": message, "since": since,
    }));
    let _ = write!(io::stderr(), "{}", record(state, kind, &message));
}

fn shorten(text: &str) -> String {
    let text = text.split_whitespace().collect::<Vec<_>>().join(" ");
    text.chars().take(MESSAGE_LIMIT).collect()
}

fn record(state: &str, kind: Option<&str>, message: &str) -> String {
    let field = |name: &str, value: &str| {
        // A field ends at a colon, and the whole record at a control character.
        let value: String = value
            .chars()
            .filter(|character| *character != ':' && !character.is_control())
            .collect();
        match value.is_empty() {
            true => value,
            false => format!(":{name}={value}"),
        }
    };
    let kind = field("kind", kind.unwrap_or_default());
    let message = field("msg", message);
    format!("\x1b]7501;:state={state}:app=better-claude{kind}{message}\x07")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_record_has_no_colon_or_control_character_in_its_values() {
        assert_eq!(
            record("working", None, "fix a::b\x07\x1b now"),
            "\x1b]7501;:state=working:app=better-claude:msg=fix ab now\x07"
        );
    }

    #[test]
    fn goes_on_working_only_when_every_approval_is_answered() {
        let mut status = Status::default();
        for id in ["one", "two"] {
            status.note_claude(&json!({
                "type": "control_request", "request_id": id,
                "request": { "subtype": "can_use_tool", "tool_name": "Bash" },
            }));
        }
        status
            .note_page(&json!({ "type": "control_response", "response": { "request_id": "one" } }));
        assert_eq!(status.waiting.len(), 1);
        status.note_claude(&json!({ "type": "control_cancel_request", "request_id": "two" }));
        assert!(status.waiting.is_empty());
    }

    #[test]
    fn a_message_does_not_hide_that_an_approval_is_awaited() {
        let mut status = Status::default();
        status.note_claude(&json!({
            "type": "control_request", "request_id": "one",
            "request": { "subtype": "can_use_tool", "tool_name": "Bash" },
        }));
        status.note_page(&json!({ "type": "user", "message": { "content": "yes" } }));
        assert_eq!(status.state, "blocked");
    }

    #[test]
    fn a_failure_is_still_shown_after_claude_has_ended() {
        let mut status = Status::default();
        status.note_claude(&json!({ "type": "result", "is_error": true }));
        status.note_exit();
        assert_eq!(status.state, "error");
    }
}
