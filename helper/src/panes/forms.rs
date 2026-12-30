use std::thread;
use std::time::Duration;

use serde_json::Value;

use super::owner::Owner;
use crate::chat;

const RETRY: Duration = Duration::from_secs(1);
const DELIVER_AGAIN: Duration = Duration::from_secs(5);

// Passes on every submission of a page until its pane is closed. `count` is of those before.
pub fn follow(owner: &Owner, pane: &str, mut count: u64) {
    let modulo = &owner.kit.modulo;
    let mut told = String::new();
    loop {
        match modulo.wait_for_next(pane, count) {
            Ok(submission) => {
                deliver(owner, &message_of(pane, &submission.values));
                count = submission.count;
                owner.note_submissions(pane, count);
            }
            Err(_) if modulo.is_gone(pane) => return,
            Err(error) => {
                let problem = error.to_string();
                if problem.contains("--after") && problem != told {
                    chat::report_failure("This modulo is too old to pass on forms. Update it.");
                    told = problem;
                }
                thread::sleep(RETRY);
            }
        }
    }
}

// What the user filled in must not get lost because Claude cannot be started right now.
fn deliver(owner: &Owner, message: &str) {
    let mut is_told = false;
    while let Err(problem) = (owner.submit)(message.into()) {
        if !is_told {
            chat::report_failure(&format!(
                "{problem}. The form is sent again when that works."
            ));
        }
        is_told = true;
        thread::sleep(DELIVER_AGAIN);
    }
}

fn message_of(pane: &str, values: &Value) -> String {
    let fields = values.as_object().into_iter().flatten();
    let lines = fields.map(|(name, value)| format!("\n{name}: {}", text_of(value)));
    format!(
        "Submitted the form in pane {pane}:{}",
        lines.collect::<String>()
    )
}

fn text_of(value: &Value) -> String {
    match value {
        Value::String(text) => text.clone(),
        Value::Array(several) => several.iter().map(text_of).collect::<Vec<_>>().join(", "),
        other => other.to_string(),
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn a_message_has_a_line_for_each_field() {
        let values = json!({ "city": "Porto", "days": ["mon", "tue"] });
        assert_eq!(
            message_of("p4", &values),
            "Submitted the form in pane p4:\ncity: Porto\ndays: mon, tue"
        );
    }
}
