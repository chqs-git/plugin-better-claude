// Each test file is built on its own, and uses only a part of this.
#![allow(dead_code)]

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

pub struct Helper {
    pub process: Child,
    input: ChildStdin,
    messages: Receiver<Value>,
    pub root: PathBuf,
}

impl Helper {
    pub fn start(test: &str, arguments: &[&str], variables: &[(&str, &str)]) -> Self {
        let tests = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests");
        // Not the usual temporary folder: its long path does not fit in a socket address.
        let root = PathBuf::from("/tmp").join(format!("bc-{test}-{}", std::process::id()));
        fs::create_dir_all(root.join("bin")).unwrap();
        symlink(tests.join("fake-claude.sh"), root.join("bin/claude")).unwrap();
        symlink(tests.join("fake-modulo.sh"), root.join("bin/modulo")).unwrap();
        let mut process = Command::new(env!("CARGO_BIN_EXE_better-claude-helper"))
            .args(arguments)
            .current_dir(&root)
            .env(
                "PATH",
                format!("{}:/usr/bin:/bin", root.join("bin").display()),
            )
            .env("HOME", &root)
            .env("MODULO_PROGRAM", root.join("bin/modulo"))
            .env_remove("HC_TERMINAL_SOCKET")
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

    pub fn send(&mut self, message: Value) {
        writeln!(self.input, "{message}").unwrap();
    }

    pub fn received(&self, name: &str) -> Vec<Value> {
        let text = fs::read_to_string(self.root.join(name)).unwrap();
        text.lines()
            .map(|line| serde_json::from_str(line).unwrap())
            .collect()
    }

    pub fn say(&mut self, text: &str) {
        self.send(json!({ "type": "user", "message": { "role": "user", "content": text } }));
    }

    // Everything up to and including the first message that has these fields.
    pub fn until(&self, wanted: Value) -> Vec<Value> {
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
}

impl Drop for Helper {
    fn drop(&mut self) {
        let _ = self.process.kill();
        let _ = self.process.wait();
        // What cleans up after the helper may still be writing there.
        while self.root.exists() {
            let _ = fs::remove_dir_all(&self.root);
        }
    }
}

pub fn status(state: &str) -> Value {
    json!({ "type": "status", "state": state })
}
