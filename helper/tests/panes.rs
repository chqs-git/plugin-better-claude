mod common;

use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::Path;
use std::thread;
use std::time::{Duration, Instant};

use common::{status, Helper};
use serde_json::json;

const CHAT: &str = "{\"id\":\"p1\",\"type\":\"claude\"}\n";

fn eventually(what: &str, is_so: impl Fn() -> bool) {
    let deadline = Instant::now() + Duration::from_secs(20);
    while !is_so() {
        assert!(Instant::now() < deadline, "never: {what}");
        thread::sleep(Duration::from_millis(20));
    }
}

fn read(root: &Path, name: &str) -> String {
    fs::read_to_string(root.join(name)).unwrap_or_default()
}

fn submission(city: &str) -> serde_json::Value {
    let content = format!("Submitted the form in pane p2:\ncity: {city}");
    json!({ "type": "page_input", "message": {
        "type": "user", "message": { "role": "user", "content": content },
    } })
}

fn submit(root: &Path, pane: &str, values: &str) {
    let mut file = OpenOptions::new()
        .create(true)
        .append(true)
        .open(root.join(pane))
        .unwrap();
    writeln!(file, "{values}").unwrap();
}

#[test]
fn every_submission_becomes_a_message_once() {
    let opens = [("PANE_COMMANDS", "modulo pane open --html form.html")];
    let helper = Helper::start("form", &["--pane", "p1"], &opens);
    let seen = helper.until(json!({ "type": "pane", "id": "p2", "submissions": 0 }));
    assert_eq!(seen.last().unwrap()["label"], "form.html");

    submit(&helper.root, "p2", r#"{"city":"Porto"}"#);
    helper.until(submission("Porto"));
    let seen = helper.until(json!({ "type": "pane", "submissions": 1 }));
    let known = json!([seen.last().unwrap()]).to_string();
    submit(&helper.root, "p2", r#"{"city":"Porto"}"#);
    helper.until(submission("Porto"));

    // Another helper only passes on what is new since the last one.
    let next = Helper::start("next", &["--pane", "p1", "--panes", &known], &[]);
    fs::write(next.root.join("panes"), "{\"id\":\"p2\"}").unwrap();
    submit(&next.root, "p2", r#"{"city":"Porto"}"#);
    next.until(status("idle"));
    thread::sleep(Duration::from_millis(500));
    submit(&next.root, "p2", r#"{"city":"Faro"}"#);
    let seen = next.until(submission("Faro"));
    let messages = seen
        .iter()
        .filter(|message| message["type"] == "page_input");
    assert_eq!(messages.count(), 1);
}

#[test]
fn a_form_waits_until_claude_can_be_started() {
    // Its recording is missing, so Claude ends at once.
    let opens = [
        ("PANE_COMMANDS", "modulo pane open --html form.html"),
        ("RECORDING", "missing"),
    ];
    let helper = Helper::start("late", &["--pane", "p1"], &opens);
    helper.until(json!({ "type": "exited" }));
    let claude = helper.root.join("bin/claude");
    let away = helper.root.join("bin/away");
    fs::rename(&claude, &away).unwrap();
    submit(&helper.root, "p2", r#"{"city":"Porto"}"#);
    helper.until(json!({ "type": "failed" }));
    fs::rename(&away, &claude).unwrap();
    helper.until(submission("Porto"));
}

const OPENS_ALL: &str = "modulo pane open --html form.html; modulo pane open --run 'npm run dev'; \
                         modulo pane open --run 'sleep 9' --place hidden";

#[test]
fn closing_the_chat_closes_its_panes_and_asks_about_running_ones() {
    let opens = [("PANE_COMMANDS", OPENS_ALL)];
    let mut helper = Helper::start("closing", &["--pane", "p1"], &opens);
    helper.until(json!({ "type": "pane", "id": "t7" }));
    let calls = read(&helper.root, "calls");
    assert!(
        calls.contains("--run npm run dev --beside p1 parent=\n"),
        "{calls}"
    );

    helper.process.kill().unwrap();
    let root = helper.root.clone();
    eventually("the question", || read(&root, "panes").contains("p9"));
    let question = read(&root, "question");
    assert!(question.contains("npm run dev") && !question.contains("sleep 9"));
    let left = read(&root, "panes");
    assert!(!left.contains("p2") && !left.contains("t7"), "{left}");
    submit(&root, "p9", r#"{"act":"end"}"#);
    eventually("all closed", || read(&root, "panes").is_empty());
}

#[test]
fn panes_stay_until_the_chat_is_closed_too() {
    let opens = [("PANE_COMMANDS", "modulo pane open --html form.html")];
    let mut helper = Helper::start("stays", &["--pane", "p1"], &opens);
    helper.until(json!({ "type": "pane", "id": "p2" }));
    let form = read(&helper.root, "panes");
    fs::write(helper.root.join("panes"), format!("{CHAT}{form}")).unwrap();

    helper.process.kill().unwrap();
    let root = helper.root.clone();
    eventually("a look", || read(&root, "calls").contains("pane list"));
    thread::sleep(Duration::from_millis(300));
    assert!(read(&root, "panes").contains("p2"));

    fs::write(root.join("panes"), form).unwrap();
    eventually("all closed", || read(&root, "panes").is_empty());
}

#[test]
fn a_page_can_be_piped_in() {
    let opens = [(
        "PANE_COMMANDS",
        "echo '<form>city</form>' | modulo pane open --place right --html -",
    )];
    let helper = Helper::start("piped", &["--pane", "p1"], &opens);
    helper.until(json!({ "type": "pane", "is_page": true }));
    assert_eq!(read(&helper.root, "piped"), "<form>city</form>\n");
}
