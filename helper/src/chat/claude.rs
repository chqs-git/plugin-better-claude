use std::io::{self, BufReader, Write};
use std::path::Path;
use std::process::{Child, ChildStdin, ChildStdout, Command, Stdio};
use std::sync::mpsc::{channel, Receiver, Sender};
use std::thread::{self, JoinHandle};

use serde_json::Value;

use super::find;
use crate::lines;
use crate::panes::{self, Kit};

// Teaches Claude the blocks that the page draws.
const RULES: &str = include_str!("rules.md");

pub struct Claude {
    child: Child,
    // Claude's stdin stays open as long as this does. Closed early, every approval fails with "Stream closed".
    input: Sender<Value>,
    writer: JoinHandle<Vec<Value>>,
}

pub struct Ended {
    pub code: Option<i32>,
    pub undelivered: Vec<Value>,
}

pub struct Started {
    pub claude: Claude,
    pub events: Events,
}

pub struct Events {
    lines: Box<dyn Iterator<Item = Value> + Send>,
    answers: Sender<String>,
}

pub fn start(
    program: &Path,
    folder: &Path,
    resume: Option<&str>,
    setup: Vec<Value>,
    kit: Option<&Kit>,
) -> io::Result<Started> {
    let mut command = Command::new(program);
    command
        .args(["-p", "--verbose", "--include-partial-messages"])
        .args(["--input-format", "stream-json"])
        .args(["--output-format", "stream-json"])
        .args(["--permission-prompt-tool", "stdio"])
        .env("PATH", find::path());
    match kit {
        Some(kit) => {
            let rules = format!("{RULES}\n{}", panes::RULES);
            command.args(["--append-system-prompt", &rules]);
            command.env("PATH", kit.path(find::path()));
            kit.give_to(&mut command);
        }
        None => {
            command.args(["--append-system-prompt", RULES]);
        }
    }
    if let Some(id) = resume {
        command.args(["--resume", id]);
    }
    let mut child = command
        .current_dir(folder)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()?;
    let stdin = child.stdin.take().unwrap();
    let stdout: ChildStdout = child.stdout.take().unwrap();
    let (input, messages) = channel();
    let (answers, answered) = channel();
    let writer = thread::spawn(move || write_input(stdin, setup, answered, messages));
    Ok(Started {
        claude: Claude {
            child,
            input,
            writer,
        },
        events: Events {
            lines: Box::new(lines::read(BufReader::new(stdout))),
            answers,
        },
    })
}

// The first message must not reach Claude before its model and mode, so each request waits for its answer.
// Gives the messages that Claude did not get.
fn write_input(
    mut stdin: ChildStdin,
    setup: Vec<Value>,
    answered: Receiver<String>,
    messages: Receiver<Value>,
) -> Vec<Value> {
    let mut is_open = setup.iter().all(|request| {
        writeln!(stdin, "{request}").is_ok()
            && answered.iter().any(|id| request["request_id"] == *id)
    });
    let mut undelivered = vec![];
    for message in messages {
        is_open = is_open && writeln!(stdin, "{message}").is_ok();
        if !is_open {
            undelivered.push(message);
        }
    }
    undelivered
}

impl Claude {
    pub fn send(&self, message: Value) {
        // The writer listens until `end`, so this cannot fail.
        let _ = self.input.send(message);
    }

    // Its `Events` must be gone, or the writer may wait for an answer forever.
    pub fn end(mut self) -> Ended {
        drop(self.input);
        let code = self.child.wait().ok().and_then(|status| status.code());
        let undelivered = self.writer.join().unwrap_or_default();
        Ended { code, undelivered }
    }
}

impl Iterator for Events {
    type Item = Value;

    fn next(&mut self) -> Option<Value> {
        let event = self.lines.next()?;
        if event["type"] == "control_response" {
            if let Some(id) = event["response"]["request_id"].as_str() {
                let _ = self.answers.send(id.into());
            }
        }
        Some(event)
    }
}
