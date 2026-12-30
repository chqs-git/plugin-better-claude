use std::collections::BTreeMap;
use std::env;
use std::fs;
use std::io;
use std::os::unix::process::CommandExt;
use std::process::{ChildStdin, Command, Stdio};
use std::thread;
use std::time::Duration;

use super::modulo::{Listed, Modulo};
use super::report::Pane;
use super::Kit;
use crate::lines;

pub const ARGUMENT: &str = "--close-leftovers";
const LOOK_EVERY: Duration = Duration::from_secs(2);

// Closing the chat ends its helper, so another process cleans up after it. It is told of every pane, and
// knows that the helper is gone when its input ends.
pub fn watch(kit: &Kit) -> io::Result<ChildStdin> {
    // The hangup that ends the helper must not end this one.
    let mut command = Command::new("nohup");
    command.arg(env::current_exe()?).arg(ARGUMENT);
    kit.give_to(&mut command);
    let mut child = command
        .process_group(0)
        .env_remove("HC_TERMINAL_ID")
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()?;
    Ok(child.stdin.take().unwrap())
}

pub fn run() -> io::Result<()> {
    let kit = Kit::given()?;
    let panes: BTreeMap<String, Pane> = lines::read(io::stdin().lock())
        .filter_map(|message| Pane::read(&message))
        .map(|pane| (pane.id.clone(), pane))
        .collect();
    if !panes.is_empty() {
        if let Some(listed) = wait_for_the_chat_to_close(&kit) {
            clean_up(&kit.modulo, &panes, listed);
        }
    }
    let _ = fs::remove_dir_all(&kit.folder);
    Ok(())
}

// The helper can end long before the chat does. Gives the panes that are left, or `None` when the next
// helper looks after them.
fn wait_for_the_chat_to_close(kit: &Kit) -> Option<Vec<Listed>> {
    loop {
        if !kit.folder.exists() || kit.is_replaced() {
            return None;
        }
        if let Ok(listed) = kit.modulo.list() {
            if !listed.iter().any(|row| row.id == kit.chat) {
                return Some(listed);
            }
        }
        thread::sleep(LOOK_EVERY);
    }
}

fn clean_up(modulo: &Modulo, panes: &BTreeMap<String, Pane>, listed: Vec<Listed>) {
    let open = listed.into_iter().filter(|row| panes.contains_key(&row.id));
    let (idle, running): (Vec<_>, Vec<_>) = open.partition(|row| is_idle(modulo, row));
    close(modulo, &idle);
    if !running.is_empty() && wants_to_end(modulo, &running, panes) {
        close(modulo, &running);
    }
}

// Whether it can go without asking. A plugin's pane cannot say that it is busy, so it counts as running.
fn is_idle(modulo: &Modulo, pane: &Listed) -> bool {
    let shows_a_page = ["html", "web"].contains(&pane.kind.as_str());
    pane.is_hidden || shows_a_page || modulo.has_ended(&pane.id) || modulo.is_gone(&pane.id)
}

fn close(modulo: &Modulo, panes: &[Listed]) {
    for pane in panes {
        // The user may have closed it in the meantime.
        let _ = modulo.close(&pane.id);
    }
}

// Closing the question keeps them.
fn wants_to_end(modulo: &Modulo, running: &[Listed], panes: &BTreeMap<String, Pane>) -> bool {
    let labels = running.iter().map(|row| panes[&row.id].label.as_str());
    let Ok(question) = modulo.open_page(&question(labels), &running[0].id) else {
        return false;
    };
    loop {
        match modulo.wait_for_form(&question) {
            Ok(answer) => {
                let _ = modulo.close(&question);
                return answer["act"] == "end";
            }
            Err(_) if modulo.is_gone(&question) => return false,
            // herdr-core may be restarting.
            Err(_) => thread::sleep(LOOK_EVERY),
        }
    }
}

fn question<'a>(labels: impl Iterator<Item = &'a str>) -> String {
    let items: String = labels
        .map(|label| format!("<li><code>{}</code></li>", escape(label)))
        .collect();
    format!(
        "<title>Still running</title><form><p>You closed the Claude chat that opened this. Still running:</p>\
         <ul>{items}</ul><p><button name=\"act\" value=\"end\">End and close</button> \
         <button name=\"act\" value=\"keep\">Keep running</button></p></form>"
    )
}

fn escape(text: &str) -> String {
    text.replace('&', "&amp;").replace('<', "&lt;")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_command_is_shown_as_text() {
        let html = question(["cat <a && b"].into_iter());
        assert!(html.contains("<code>cat &lt;a &amp;&amp; b</code>"));
    }
}
