mod forms;
mod kit;
mod leftovers;
mod modulo;
mod owner;
mod report;
pub mod stand_in;

use std::io;
use std::path::PathBuf;

use serde_json::Value;

pub use kit::Kit;
pub use leftovers::{run as close_leftovers, ARGUMENT as LEFTOVERS};
use owner::Owner;

// Teaches Claude the `modulo pane` command.
pub const RULES: &str = include_str!("rules.md");

#[derive(Debug, Default, PartialEq)]
pub struct Given {
    // The pane of the chat itself.
    pub chat: Option<String>,
    // What a helper before this one said about the panes that the chat opened.
    pub known: Option<String>,
}

// `submit` gets the message for each form that is submitted in a pane the chat opened.
pub fn start(
    chat: String,
    known: Option<&str>,
    modulo: PathBuf,
    submit: impl Fn(String) -> Result<(), String> + Send + Sync + 'static,
) -> io::Result<Kit> {
    let kit = Kit::create(chat, modulo)?;
    let owner = Owner::start(&kit, Box::new(submit))?;
    let known: Vec<Value> = known
        .and_then(|text| serde_json::from_str(text).ok())
        .unwrap_or_default();
    known
        .iter()
        .filter_map(report::Pane::read)
        .for_each(|pane| owner.adopt(pane));
    report::listen(&kit.socket(), owner)?;
    Ok(kit)
}
