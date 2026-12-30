use std::env;
use std::io::{self, Write};
use std::os::unix::net::UnixStream;
use std::path::PathBuf;
use std::process::{Command, Stdio};

use serde_json::Value;

use crate::lines;

// The real `modulo pane` command.
#[derive(Clone)]
pub struct Modulo {
    pub program: PathBuf,
}

impl Modulo {
    fn ask(&self, arguments: &[&str], input: &str) -> io::Result<String> {
        if !is_core_running() {
            return Err(io::Error::other("herdr-core is not running"));
        }
        let mut child = Command::new(&self.program)
            .arg("pane")
            .args(arguments)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()?;
        // Closed at once, since only `--html -` reads it. A command that does not may be gone already.
        let _ = child.stdin.take().unwrap().write_all(input.as_bytes());
        let output = child.wait_with_output()?;
        match output.status.success() {
            true => Ok(String::from_utf8_lossy(&output.stdout).trim().into()),
            false => Err(io::Error::other(String::from_utf8_lossy(&output.stderr))),
        }
    }

    pub fn open_page(&self, html: &str, beside: &str) -> io::Result<String> {
        let place = ["--place", "down", "--beside", beside];
        self.ask(&[&["open", "--html", "-"], &place[..]].concat(), html)
    }

    pub fn close(&self, pane: &str) -> io::Result<()> {
        self.ask(&["close", pane], "").map(drop)
    }

    pub fn wait_for_form(&self, pane: &str) -> io::Result<Value> {
        Ok(serde_json::from_str(&self.ask(&["wait", pane], "")?)?)
    }

    // Until it is submitted for more than the given number of times.
    pub fn wait_for_next(&self, pane: &str, after: u64) -> io::Result<Submission> {
        let answer = self.ask(&["wait", pane, "--after", &after.to_string()], "")?;
        let mut answer: Value = serde_json::from_str(&answer)?;
        let count = answer["submission"].as_u64();
        Ok(Submission {
            count: count.ok_or_else(|| io::Error::other("an answer without a count"))?,
            values: answer["values"].take(),
        })
    }

    pub fn has_ended(&self, pane: &str) -> bool {
        self.ask(&["wait", pane, "--timeout", "0"], "").is_ok()
    }

    pub fn list(&self) -> io::Result<Vec<Listed>> {
        let rows = self.ask(&["list"], "")?;
        let field = |row: &Value, name: &str| row[name].as_str().unwrap_or_default().into();
        Ok(lines::read(rows.as_bytes())
            .map(|row| Listed {
                id: field(&row, "id"),
                kind: field(&row, "type"),
                is_hidden: row.get("hidden_in").is_some(),
            })
            .collect())
    }

    // An unanswered question is no proof: herdr-core may be restarting.
    pub fn is_gone(&self, pane: &str) -> bool {
        self.list()
            .is_ok_and(|panes| !panes.iter().any(|listed| listed.id == pane))
    }
}

pub struct Listed {
    pub id: String,
    pub kind: String,
    pub is_hidden: bool,
}

pub struct Submission {
    pub count: u64,
    pub values: Value,
}

// `modulo` would start one again that the user stopped.
fn is_core_running() -> bool {
    env::var_os("HC_TERMINAL_SOCKET").is_none_or(|socket| UnixStream::connect(socket).is_ok())
}
