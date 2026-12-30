use crate::chat::Options;
use crate::panes;

pub const USAGE: &str =
    "usage: better-claude-helper [--resume ID] [--model NAME] [--effort LEVEL] \
                         [--permission-mode MODE] [--pane ID] [--panes JSON]\n       better-claude-helper --version";

#[derive(Debug, PartialEq)]
pub enum Action {
    Version,
    // Only for the process that the helper starts itself.
    CloseLeftovers,
    Chat(Options),
}

pub fn read(mut arguments: impl Iterator<Item = String>) -> Result<Action, String> {
    let mut options = Options::default();
    while let Some(name) = arguments.next() {
        let field = match name.as_str() {
            "--version" => return Ok(Action::Version),
            panes::LEFTOVERS => return Ok(Action::CloseLeftovers),
            "--pane" => &mut options.panes.chat,
            "--panes" => &mut options.panes.known,
            "--resume" => &mut options.resume,
            "--model" => &mut options.settings.model,
            "--effort" => &mut options.settings.effort,
            "--permission-mode" => &mut options.settings.mode,
            _ => return Err(format!("unknown argument: {name}")),
        };
        let value = arguments.next().filter(|value| !value.is_empty());
        *field = Some(value.ok_or_else(|| format!("{name} needs a value"))?);
    }
    Ok(Action::Chat(options))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn read_words(words: &str) -> Result<Action, String> {
        read(words.split_whitespace().map(String::from))
    }

    #[test]
    fn reads_what_a_chat_starts_with() {
        let Ok(Action::Chat(options)) = read_words("--resume a-1 --permission-mode plan") else {
            panic!("expected a chat");
        };
        assert_eq!(options.resume.as_deref(), Some("a-1"));
        assert_eq!(options.settings.mode.as_deref(), Some("plan"));
        assert_eq!(options.settings.model, None);
    }

    #[test]
    fn refuses_a_name_without_a_value() {
        assert!(read_words("--model").is_err());
        assert!(read_words("--nope x").is_err());
    }
}
