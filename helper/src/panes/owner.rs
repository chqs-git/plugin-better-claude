use std::collections::HashMap;
use std::io::{self, Write};
use std::process::ChildStdin;
use std::sync::{Arc, Mutex};
use std::thread;

use super::report::{Pane, Report};
use super::{forms, leftovers, Kit};
use crate::lines;

type Submit = Box<dyn Fn(String) -> Result<(), String> + Send + Sync>;

// Knows which panes the chat opened.
pub struct Owner {
    pub kit: Kit,
    pub submit: Submit,
    panes: Mutex<HashMap<String, Pane>>,
    leftovers: Mutex<ChildStdin>,
}

impl Owner {
    pub fn start(kit: &Kit, submit: Submit) -> io::Result<Arc<Self>> {
        Ok(Arc::new(Self {
            kit: kit.clone(),
            submit,
            panes: Mutex::default(),
            leftovers: Mutex::new(leftovers::watch(kit)?),
        }))
    }

    pub fn take(self: &Arc<Self>, Report { target, pane }: Report) {
        let Some(target) = target else {
            self.keep(pane.clone());
            return self.follow(pane);
        };
        // The user's own panes stay theirs when Claude moves or changes them.
        let Some(known) = self.find(&target) else {
            return;
        };
        if pane.id != target {
            // A hidden terminal was shown, which gave it a pane.
            let label = known.label;
            let shown = Pane { label, ..pane };
            self.keep(shown.clone());
            self.follow(shown);
        } else if !pane.label.is_empty() {
            let label = pane.label;
            self.keep(Pane { label, ..known });
        }
    }

    pub fn adopt(self: &Arc<Self>, pane: Pane) {
        self.remember(&pane);
        self.follow(pane);
    }

    fn follow(self: &Arc<Self>, pane: Pane) {
        if pane.is_page {
            let owner = self.clone();
            thread::spawn(move || forms::follow(&owner, &pane.id, pane.submissions));
        }
    }

    pub fn note_submissions(&self, id: &str, submissions: u64) {
        if let Some(known) = self.find(id) {
            self.keep(Pane {
                submissions,
                ..known
            });
        }
    }

    fn find(&self, id: &str) -> Option<Pane> {
        self.panes.lock().unwrap().get(id).cloned()
    }

    // The page keeps it too, for a helper that is started after this one.
    // It is told last: this helper can be ended right after, and what cleans up must know the pane by then.
    fn keep(&self, pane: Pane) {
        self.remember(&pane);
        lines::write(&pane.message());
    }

    fn remember(&self, pane: &Pane) {
        self.panes
            .lock()
            .unwrap()
            .insert(pane.id.clone(), pane.clone());
        let _ = writeln!(self.leftovers.lock().unwrap(), "{}", pane.message());
    }
}
