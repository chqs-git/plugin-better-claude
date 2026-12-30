mod claude;
mod find;
mod settings;
mod status;

use std::collections::{HashMap, HashSet};
use std::io;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::thread;

use serde_json::{json, Value};

use crate::files::Files;
use crate::panes::{self, Kit};
use crate::{history, lines};
use claude::{Claude, Ended, Events};
pub use settings::Settings;
use status::Status;

const PUBLIC_FIELDS: [&str; 4] = ["applied", "commands", "current_permission_mode", "models"];

#[derive(Debug, Default, PartialEq)]
pub struct Options {
    pub resume: Option<String>,
    pub settings: Settings,
    pub panes: panes::Given,
}

struct Chat {
    folder: PathBuf,
    files: Files,
    program: PathBuf,
    // None when Claude cannot open panes.
    kit: Option<Kit>,
    // What to resume when Claude has to be started again.
    session: Option<String>,
    is_session_gone: bool,
    // The ids of the requests whose answers hold the user's settings or account.
    private_requests: HashSet<String>,
    settings: Settings,
    // By id, the requests of the page that Claude has not answered yet: it can refuse a setting.
    asked: HashMap<String, Value>,
    status: Status,
    claude: Option<Claude>,
}

type SharedChat = Arc<Mutex<Chat>>;

pub fn run(options: Options) -> io::Result<()> {
    let folder = std::env::current_dir()?;
    let chat = Arc::new(Mutex::new(Chat {
        files: Files::follow(&folder),
        folder,
        program: find::claude().ok_or_else(|| io::Error::other(find::MISSING))?,
        kit: None,
        session: options.resume,
        is_session_gone: false,
        private_requests: HashSet::new(),
        settings: options.settings,
        asked: HashMap::new(),
        status: Status::default(),
        claude: None,
    }));
    {
        // A form that was submitted before must wait until Claude is started, or it starts another.
        let mut starting = chat.lock().unwrap();
        starting.kit = start_panes(&chat, options.panes);
        start_claude(&chat, &mut starting)?;
        starting.status.report_idle();
    }
    for message in lines::read(io::stdin().lock()) {
        if let Err(problem) = take_from_page(&chat, message) {
            report_failure(&problem);
        }
    }
    Ok(())
}

// A chat without panes is better than none.
fn start_panes(shared: &SharedChat, given: panes::Given) -> Option<Kit> {
    let modulo = find::modulo()?;
    let shared = shared.clone();
    let submit = move |text| {
        let message = json!({ "type": "user", "message": { "role": "user", "content": text } });
        take_from_page(&shared, message)
    };
    panes::start(given.chat?, given.known.as_deref(), modulo, submit)
        .inspect_err(|error| report_failure(&format!("Claude cannot open panes: {error}")))
        .ok()
}

fn start_claude(shared: &SharedChat, chat: &mut Chat) -> io::Result<()> {
    let setup = chat.settings.requests();
    for request in &setup {
        chat.note_private_request(request);
    }
    let started = claude::start(
        &chat.program,
        &chat.folder,
        chat.session.as_deref(),
        setup,
        chat.kit.as_ref(),
    )?;
    chat.claude = Some(started.claude);
    lines::write(&json!({ "type": "started", "folder": chat.folder, "resume": chat.session }));
    let shared = shared.clone();
    thread::spawn(move || follow(&shared, started.events));
    Ok(())
}

fn follow(shared: &SharedChat, events: Events) {
    for event in events {
        shared.lock().unwrap().take_from_claude(event);
    }
    let mut chat = shared.lock().unwrap();
    let Some(Ended { code, undelivered }) = chat.claude.take().map(Claude::end) else {
        return;
    };
    lines::write(&json!({ "type": "exited", "code": code }));
    chat.status.note_exit();
    if let Err(problem) = redeliver(shared, &mut chat, undelivered) {
        report_failure(&problem);
    }
}

// Only a lost session is worth a second try: without it, Claude starts in another way.
fn redeliver(shared: &SharedChat, chat: &mut Chat, messages: Vec<Value>) -> Result<(), String> {
    let is_session_gone = std::mem::take(&mut chat.is_session_gone);
    let messages: Vec<_> = messages
        .into_iter()
        .filter(|message| message["type"] == "user")
        .collect();
    if messages.is_empty() {
        return Ok(());
    }
    if !is_session_gone {
        return Err("Claude ended before it got your last message. Send it again.".into());
    }
    start_claude(shared, chat).map_err(could_not_start)?;
    messages
        .into_iter()
        .try_for_each(|message| chat.deliver(message))
}

fn could_not_start(error: io::Error) -> String {
    format!("could not start Claude: {error}")
}

pub fn report_failure(problem: &str) {
    lines::write(&json!({ "type": "failed", "message": problem }));
}

fn take_from_page(shared: &SharedChat, message: Value) -> Result<(), String> {
    match message["type"].as_str() {
        // A setting changed while Claude is not running starts it too, or the change would be lost.
        Some("user" | "control_request") => {
            let mut chat = shared.lock().unwrap();
            if chat.claude.is_none() {
                start_claude(shared, &mut chat).map_err(could_not_start)?;
            }
            chat.pass_on(message)
        }
        Some("control_response") => {
            let mut chat = shared.lock().unwrap();
            // Another window answered first, or Claude no longer asks.
            if !chat
                .status
                .is_waiting_for(&message["response"]["request_id"])
            {
                return Ok(());
            }
            chat.pass_on(message)
        }
        Some("sessions") => {
            let folder = shared.lock().unwrap().folder.clone();
            lines::write(&json!({ "type": "sessions", "sessions": history::sessions(&folder) }));
            Ok(())
        }
        Some("history") => {
            let folder = shared.lock().unwrap().folder.clone();
            let id = message["id"].as_str().unwrap_or_default();
            let entries = history::entries(&folder, id)
                .map_err(|error| format!("could not read the session “{id}”: {error}"))?;
            lines::write(&json!({ "type": "history", "id": id, "entries": entries }));
            Ok(())
        }
        Some("file") => {
            let file = message["file"].as_str().ok_or("which file?")?;
            shared.lock().unwrap().files.add(file);
            Ok(())
        }
        Some("drop_file") => {
            let file = message["file"].as_str().ok_or("which file?")?;
            shared.lock().unwrap().files.drop(file);
            Ok(())
        }
        _ => Err(format!("unknown message: {}", message["type"])),
    }
}

impl Chat {
    fn pass_on(&mut self, message: Value) -> Result<(), String> {
        if self.claude.is_none() {
            return Err("Claude is not running".into());
        }
        if message["type"] == "control_request" {
            self.asked.insert(
                message["request_id"].to_string(),
                message["request"].clone(),
            );
        }
        self.note_private_request(&message);
        // Every window learns from this what was sent or answered in another one.
        lines::write(&json!({ "type": "page_input", "message": message }));
        self.deliver(message)
    }

    fn deliver(&mut self, message: Value) -> Result<(), String> {
        let claude = self.claude.as_ref().ok_or("Claude is not running")?;
        self.status.note_page(&message);
        claude.send(message);
        Ok(())
    }

    fn take_from_claude(&mut self, mut event: Value) {
        self.hide_private_answer(&mut event);
        lines::write(&event);
        // Only a reply proves that the session was saved, so that it can be resumed.
        if event["type"] == "assistant" {
            if let Some(id) = event["session_id"].as_str() {
                self.session = Some(id.into());
            }
        }
        // After /clear, the old session must not come back.
        if event["type"] == "conversation_reset" {
            self.session = None;
        }
        if event["startup_failure_reason"] == "resume_target_not_found" {
            self.session = None;
            self.is_session_gone = true;
        }
        if let Some(mode) = event["permissionMode"].as_str() {
            self.settings.mode = Some(mode.into());
        }
        self.note_answer(&event);
        self.status.note_claude(&event);
        self.refuse_unknown_request(&event);
    }

    // Claude would wait forever for an answer that no window can give.
    fn refuse_unknown_request(&self, event: &Value) {
        let subtype = &event["request"]["subtype"];
        if event["type"] != "control_request" || subtype == "can_use_tool" {
            return;
        }
        let problem = format!("Unsupported control request subtype: {subtype}");
        if let Some(claude) = &self.claude {
            claude.send(json!({ "type": "control_response", "response": {
                "subtype": "error", "request_id": event["request_id"], "error": problem,
            } }));
        }
    }

    fn note_answer(&mut self, event: &Value) {
        if event["type"] != "control_response" {
            return;
        }
        let answer = &event["response"];
        let request = self.asked.remove(&answer["request_id"].to_string());
        if let Some(request) = request.filter(|_| answer["subtype"] == "success") {
            self.settings.note(&request);
        }
    }

    fn note_private_request(&mut self, message: &Value) {
        let subtype = &message["request"]["subtype"];
        if subtype == "get_settings" || subtype == "initialize" {
            self.private_requests
                .insert(message["request_id"].to_string());
        }
    }

    // They can hold keys and tokens, and all that is written here is kept in a log.
    fn hide_private_answer(&self, event: &mut Value) {
        let id = event["response"]["request_id"].to_string();
        if event["type"] != "control_response" || !self.private_requests.contains(&id) {
            return;
        }
        if let Some(answer) = event.pointer_mut("/response/response") {
            if let Some(fields) = answer.as_object_mut() {
                fields.retain(|name, _| PUBLIC_FIELDS.contains(&name.as_str()));
            }
        }
    }
}
