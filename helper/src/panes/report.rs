use std::io::{self, BufReader, Write};
use std::os::unix::net::{UnixListener, UnixStream};
use std::path::Path;
use std::sync::Arc;
use std::thread;

use serde_json::{json, Value};

use super::owner::Owner;
use crate::lines;

// A pane that the chat opened, as the page and the other processes are told of it.
#[derive(Clone, Debug, PartialEq)]
pub struct Pane {
    pub id: String,
    // What it runs or shows, for the user.
    pub label: String,
    pub is_page: bool,
    // How many times its form was submitted, up to the last one that was passed on.
    pub submissions: u64,
}

impl Pane {
    pub fn read(value: &Value) -> Option<Self> {
        Some(Self {
            id: value["id"].as_str()?.into(),
            label: value["label"].as_str().unwrap_or_default().into(),
            is_page: value["is_page"] == true,
            submissions: value["submissions"].as_u64().unwrap_or(0),
        })
    }

    pub fn message(&self) -> Value {
        json!({
            "type": "pane", "id": self.id, "label": self.label,
            "is_page": self.is_page, "submissions": self.submissions,
        })
    }
}

// What the stand-in did with a pane.
pub struct Report {
    // The pane or hidden terminal that the command named. None when it opened a new one.
    pub target: Option<String>,
    pub pane: Pane,
}

impl Report {
    pub fn send(&self, socket: &Path) -> io::Result<()> {
        let message = json!({ "target": self.target, "pane": self.pane.message() });
        writeln!(UnixStream::connect(socket)?, "{message}")
    }

    fn read(message: &Value) -> Option<Self> {
        Some(Self {
            target: message["target"].as_str().map(Into::into),
            pane: Pane::read(&message["pane"])?,
        })
    }
}

pub fn listen(socket: &Path, owner: Arc<Owner>) -> io::Result<()> {
    let listener = UnixListener::bind(socket)?;
    thread::spawn(move || {
        for stream in listener.incoming().flatten() {
            lines::read(BufReader::new(stream))
                .filter_map(|message| Report::read(&message))
                .for_each(|report| owner.take(report));
        }
    });
    Ok(())
}
