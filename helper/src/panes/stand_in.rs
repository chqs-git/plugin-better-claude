use std::env;
use std::ffi::OsStr;
use std::io;
use std::os::unix::process::CommandExt;
use std::path::Path;
use std::process::{Command, ExitCode, Stdio};

use super::report::{Pane, Report};
use super::Kit;

// Claude finds this program under the name of the real one.
pub const NAME: &str = "modulo";

pub fn is_called() -> bool {
    let called = env::args_os().next();
    called.is_some_and(|called| Path::new(&called).file_name() == Some(OsStr::new(NAME)))
}

// Runs the real `modulo`, and tells the chat which pane came of it.
pub fn run() -> io::Result<ExitCode> {
    let kit = Kit::given()?;
    let arguments: Vec<String> = env::args().skip(1).collect();
    let mut command = Command::new(&kit.modulo.program);
    command.args(&arguments);
    let Some(call) = Call::read(&arguments) else {
        return Err(command.exec());
    };
    if call.starts_a_program() {
        // With the helper as its parent it would end with it, before the user can be asked.
        command.env_remove("HC_TERMINAL_ID");
        if call.option("beside").is_none() {
            command.args(["--beside", &kit.chat]);
        }
    }
    // `output` alone would leave `--html -` without its page.
    command.stdin(Stdio::inherit()).stderr(Stdio::inherit());
    let output = command.output()?;
    let printed = String::from_utf8_lossy(&output.stdout);
    print!("{printed}");
    if output.status.success() {
        if let Err(error) = call.report(printed.trim()).send(&kit.folder.join("socket")) {
            eprintln!("modulo: the chat was not told about this pane: {error}");
        }
    }
    Ok(ExitCode::from(output.status.code().unwrap_or(1) as u8))
}

// A command that opens or changes a pane.
struct Call<'a> {
    is_new: bool,
    arguments: &'a [String],
}

impl<'a> Call<'a> {
    fn read(arguments: &'a [String]) -> Option<Self> {
        let [first, verb, rest @ ..] = arguments else {
            return None;
        };
        let is_known = first == "pane" && ["open", "move", "update"].contains(&verb.as_str());
        let wants_help = rest.iter().any(|word| word == "--help" || word == "-h");
        (is_known && !wants_help).then_some(Self {
            is_new: verb == "open",
            arguments: rest,
        })
    }

    fn option(&self, name: &str) -> Option<&'a str> {
        let mut words = self.arguments.iter();
        while let Some(word) = words.next() {
            if let Some(option) = word.strip_prefix("--") {
                let value = words.next();
                if option == name {
                    return value.map(String::as_str);
                }
            }
        }
        None
    }

    fn target(&self) -> Option<&'a str> {
        let mut words = self.arguments.iter();
        while let Some(word) = words.next() {
            if !word.starts_with("--") {
                return Some(word);
            }
            words.next();
        }
        None
    }

    fn starts_a_program(&self) -> bool {
        self.is_new && self.option("run").is_some()
    }

    fn report(&self, printed: &str) -> Report {
        let target = self.target().filter(|_| !self.is_new);
        // An update prints nothing.
        let id = target.filter(|_| printed.is_empty()).unwrap_or(printed);
        let content = ["run", "web", "type", "html"].map(|name| self.option(name));
        Report {
            target: target.map(Into::into),
            pane: Pane {
                id: id.into(),
                label: content
                    .into_iter()
                    .flatten()
                    .next()
                    .unwrap_or_default()
                    .into(),
                is_page: self.option("html").is_some(),
                submissions: 0,
            },
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn words(line: &str) -> Vec<String> {
        line.split(' ').map(Into::into).collect()
    }

    #[test]
    fn tells_what_was_opened_and_what_was_only_changed() {
        let opened = words("pane open --place down --html form.html");
        let call = Call::read(&opened).unwrap();
        let Report { target, pane } = call.report("p4");
        assert_eq!((target, &*pane.id, &*pane.label), (None, "p4", "form.html"));
        assert!(pane.is_page && !call.starts_a_program());

        let updated = words("pane update --run x p4");
        let Report { target, pane } = Call::read(&updated).unwrap().report("");
        assert_eq!((target.as_deref(), &*pane.id), (Some("p4"), "p4"));

        let shown = words("pane move t7 --place right");
        let Report { target, pane } = Call::read(&shown).unwrap().report("p9");
        assert_eq!((target.as_deref(), &*pane.id), (Some("t7"), "p9"));
    }

    #[test]
    fn leaves_everything_but_panes_to_the_real_one() {
        assert!(Call::read(&words("pane read p4")).is_none());
        assert!(Call::read(&words("pane open --help")).is_none());
        assert!(!Call::read(&words("pane update p4 --run x"))
            .unwrap()
            .starts_a_program());
    }
}
