use std::fs;
use std::io::{BufRead, BufReader, Write};
use std::os::unix::fs::symlink;
use std::path::PathBuf;
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::mpsc::{channel, Receiver};
use std::thread;
use std::time::Duration;

use serde_json::{json, Value};

const PATIENCE: Duration = Duration::from_secs(20);

struct Helper {
    process: Child,
    input: ChildStdin,
    messages: Receiver<Value>,
    root: PathBuf,
}

impl Helper {
    fn start(test: &str, arguments: &[&str], variables: &[(&str, &str)]) -> Self {
        let tests = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests");
        let root =
            std::env::temp_dir().join(format!("better-claude-{test}-{}", std::process::id()));
        fs::create_dir_all(root.join("bin")).unwrap();
        symlink(tests.join("fake-claude.sh"), root.join("bin/claude")).unwrap();
        let mut process = Command::new(env!("CARGO_BIN_EXE_better-claude-helper"))
            .args(arguments)
            .current_dir(&root)
            .env(
                "PATH",
                format!("{}:/usr/bin:/bin", root.join("bin").display()),
            )
            .env("RECORDINGS", tests.join("recordings"))
            .env("RECEIVED", &root)
            .env("HC_TERMINAL_ID", "t42")
            .envs(variables.iter().copied())
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .unwrap();
        let output = BufReader::new(process.stdout.take().unwrap());
        let (send, messages) = channel();
        thread::spawn(move || {
            for line in output.lines().map_while(Result::ok) {
                let _ = send.send(serde_json::from_str(&line).unwrap());
            }
        });
        Self {
            input: process.stdin.take().unwrap(),
            process,
            messages,
            root,
        }
    }

    fn send(&mut self, message: Value) {
        writeln!(self.input, "{message}").unwrap();
    }

    fn say(&mut self, text: &str) {
        self.send(json!({ "type": "user", "message": { "role": "user", "content": text } }));
    }

    // Everything up to and including the first message that has these fields.
    fn until(&self, wanted: Value) -> Vec<Value> {
        let mut seen = vec![];
        loop {
            let message = self.messages.recv_timeout(PATIENCE);
            let message = message.unwrap_or_else(|_| panic!("no {wanted} after {seen:#?}"));
            let fields = wanted.as_object().unwrap();
            let is_wanted = fields.iter().all(|(name, value)| message[name] == *value);
            seen.push(message);
            if is_wanted {
                return seen;
            }
        }
    }

    fn received(&self, name: &str) -> Vec<Value> {
        let text = fs::read_to_string(self.root.join(name)).unwrap();
        text.lines()
            .map(|line| serde_json::from_str(line).unwrap())
            .collect()
    }
}

impl Drop for Helper {
    fn drop(&mut self) {
        let _ = self.process.kill();
        let _ = self.process.wait();
        let _ = fs::remove_dir_all(&self.root);
    }
}

fn status(state: &str) -> Value {
    json!({ "type": "status", "state": state })
}

fn allow(request: &Value) -> Value {
    json!({ "type": "control_response", "response": {
        "subtype": "success", "request_id": request["request_id"],
        "response": { "behavior": "allow", "updatedInput": request["request"]["input"] },
    } })
}

const SETTINGS: [&str; 6] = [
    "--model",
    "haiku",
    "--effort",
    "low",
    "--permission-mode",
    "default",
];

#[test]
fn asks_and_replies_and_resumes_after_claude_has_ended() {
    let mut helper = Helper::start("approval", &SETTINGS, &[]);
    // Sent at once, so it has to be kept back until the settings are answered.
    helper.say("make a note");

    let seen = helper.until(status("blocked"));
    let request = seen
        .iter()
        .find(|message| message["type"] == "control_request");
    helper.send(allow(request.unwrap()));
    helper.until(status("working"));
    let seen = helper.until(status("done"));
    assert!(seen.iter().any(|message| message["result"] == "finished"));
    helper.until(json!({ "type": "exited", "code": 0 }));

    let received = helper.received("approval");
    let order: Vec<_> = received
        .iter()
        .map(|message| {
            message["request"]["subtype"]
                .as_str()
                .or(message["type"].as_str())
        })
        .map(Option::unwrap)
        .collect();
    assert_eq!(
        order,
        [
            "initialize",
            "set_model",
            "apply_flag_settings",
            "set_permission_mode",
            "get_settings",
            "user",
            "control_response",
        ]
    );

    helper.say("which file?");
    let seen = helper.until(status("done"));
    assert!(seen.iter().any(|message| message["result"] == "note.txt"));
    let started = seen.iter().find(|message| message["type"] == "started");
    let arguments = fs::read_to_string(helper.root.join("arguments")).unwrap();
    let resumed = started.unwrap()["resume"].as_str().unwrap();
    assert!(arguments
        .lines()
        .nth(1)
        .unwrap()
        .ends_with(&format!("--resume {resumed}")));
    // The settings are given again.
    assert_eq!(helper.received("resume")[1]["request"]["model"], "haiku");
}

#[test]
fn a_reply_ends_idle_when_it_is_interrupted() {
    let mut helper = Helper::start(
        "interrupt",
        &SETTINGS,
        &[("RECORDING", "interrupt"), ("STAY", "1")],
    );
    helper.say("a story");
    helper.until(json!({ "type": "stream_event" }));
    helper.send(json!({
        "type": "control_request", "request_id": "page-1", "request": { "subtype": "interrupt" },
    }));

    helper.until(json!({ "type": "result", "is_error": true }));
    helper.until(status("idle"));
}

#[test]
fn keeps_the_users_settings_out_of_the_log() {
    let mut helper = Helper::start("settings", &SETTINGS, &[]);
    helper.say("make a note");

    let seen = helper.until(status("blocked"));
    let applied = "/response/response/applied/effort";
    assert!(seen
        .iter()
        .any(|message| message.pointer(applied) == Some(&json!("low"))));
    let models = "/response/response/models/0/value";
    assert!(seen
        .iter()
        .any(|message| message.pointer(models) == Some(&json!("haiku"))));
    for private in ["TOKEN", "me@example.com"] {
        assert!(!seen
            .iter()
            .any(|message| message.to_string().contains(private)));
    }
}

#[test]
fn programs_claude_starts_know_their_terminal() {
    let mut helper = Helper::start("terminal", &SETTINGS, &[]);
    helper.say("make a note");
    helper.until(status("blocked"));

    let terminal = fs::read_to_string(helper.root.join("terminal")).unwrap();
    assert_eq!(terminal, "t42\n");
}

#[test]
fn says_what_it_cannot_do() {
    let mut helper = Helper::start("unknown", &[], &[("STAY", "1")]);
    helper.send(json!({ "type": "dance" }));
    helper.until(json!({ "type": "failed", "message": "unknown message: \"dance\"" }));
    helper.send(json!({ "type": "history", "id": "../x" }));
    helper.until(json!({ "type": "failed" }));
}

#[test]
fn a_lost_session_gives_a_new_one_that_gets_the_message() {
    let arguments = [&SETTINGS[..], &["--resume", "gone"]].concat();
    let mut helper = Helper::start("gone", &arguments, &[]);
    helper.say("make a note");
    helper.until(json!({ "type": "started", "resume": null }));
    helper.until(status("blocked"));

    let started = fs::read_to_string(helper.root.join("arguments")).unwrap();
    assert!(!started.lines().last().unwrap().contains("--resume"));
    let received = helper.received("approval");
    assert_eq!(
        received.last().unwrap()["message"]["content"],
        "make a note"
    );
}

#[test]
fn a_message_claude_did_not_get_is_reported() {
    let mut helper = Helper::start("crash", &[], &[("RECORDING", "missing")]);
    helper.say("make a note");
    let seen = helper.until(json!({ "type": "failed" }));
    let problem = seen.last().unwrap()["message"].as_str().unwrap();
    assert!(problem.contains("Send it again"), "{problem}");
}

#[test]
fn a_cleared_session_is_not_resumed_and_unknown_settings_are_hidden() {
    let mut helper = Helper::start("clear", &["--resume", "old"], &[("RECORDING", "clear")]);
    helper.say("/clear");
    let seen = helper.until(json!({ "type": "exited" }));
    assert!(!seen
        .iter()
        .any(|message| message.to_string().contains("TOKEN")));

    helper.say("hello");
    helper.until(json!({ "type": "started", "resume": null }));
}

#[test]
fn a_setting_changed_after_claude_has_ended_starts_it_again() {
    let mut helper = Helper::start("late", &["--resume", "old"], &[("RECORDING", "clear")]);
    helper.say("/clear");
    helper.until(json!({ "type": "exited" }));
    helper.send(json!({
        "type": "control_request", "request_id": "page-1",
        "request": { "subtype": "set_model", "model": "haiku" },
    }));
    helper.until(json!({ "type": "started" }));
    helper.until(json!({ "type": "page_input" }));
}

#[test]
fn a_setting_claude_refused_is_not_given_again() {
    let mut helper = Helper::start("refusal", &[], &[("RECORDING", "refusal")]);
    helper.send(json!({
        "type": "control_request", "request_id": "page-1",
        "request": { "subtype": "set_permission_mode", "mode": "auto" },
    }));
    helper.until(json!({ "type": "exited" }));

    helper.say("hello");
    helper.until(json!({ "type": "exited" }));
    let received = helper.received("refusal");
    assert_eq!(received[4]["request"]["subtype"], "get_settings");
}

#[test]
fn only_the_first_answer_reaches_claude() {
    let mut helper = Helper::start("late-answer", &SETTINGS, &[("STAY", "1")]);
    helper.say("make a note");
    let seen = helper.until(status("blocked"));
    let request = seen
        .iter()
        .find(|message| message["type"] == "control_request")
        .unwrap();
    helper.send(allow(request));
    helper.send(allow(request));
    helper.send(json!({ "type": "dance" }));

    let seen = helper.until(json!({ "type": "failed" }));
    let answers = seen.iter().filter(|message| {
        message["type"] == "page_input" && message["message"]["type"] == "control_response"
    });
    assert_eq!(answers.count(), 1);
}

#[test]
fn a_request_no_window_can_answer_is_refused() {
    let helper = Helper::start("elicitation", &[], &[("RECORDING", "elicitation")]);
    helper.until(json!({ "type": "exited" }));
    let received = helper.received("elicitation");
    let answer = &received.last().unwrap()["response"];
    assert_eq!(answer["request_id"], "ask-1");
    assert_eq!(answer["subtype"], "error");
}

#[test]
fn a_board_is_sent_again_when_its_file_changes() {
    let mut helper = Helper::start("board", &[], &[("STAY", "1")]);
    let file = helper.root.join("x.canvas");
    fs::write(&file, "one").unwrap();
    helper.send(json!({ "type": "file", "file": "x.canvas" }));
    helper.until(json!({ "type": "file", "file": "x.canvas", "text": "one" }));
    fs::write(&file, "three").unwrap();
    helper.until(json!({ "type": "file", "file": "x.canvas", "text": "three" }));

    helper.send(json!({ "type": "file", "file": "/etc/hosts" }));
    let seen = helper.until(json!({ "type": "file", "file": "/etc/hosts" }));
    assert!(seen.last().unwrap()["problem"].is_string());

    // Moved back, it has the same time and size as when it was sent.
    fs::rename(&file, helper.root.join("away")).unwrap();
    helper.send(json!({ "type": "file", "file": "x.canvas" }));
    let seen = helper.until(json!({ "type": "file", "file": "x.canvas" }));
    assert!(seen.last().unwrap()["problem"].is_string());
    fs::rename(helper.root.join("away"), &file).unwrap();
    helper.until(json!({ "type": "file", "file": "x.canvas", "text": "three" }));

    helper.send(json!({ "type": "drop_file", "file": "x.canvas" }));
    helper.send(json!({ "type": "file", "file": "x.canvas" }));
    helper.until(json!({ "type": "file", "file": "x.canvas", "text": "three" }));
}
