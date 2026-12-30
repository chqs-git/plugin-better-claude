mod arguments;
mod chat;
mod files;
mod history;
mod lines;
mod panes;

use std::env;
use std::process::ExitCode;

use arguments::{Action, USAGE};

fn main() -> ExitCode {
    if panes::stand_in::is_called() {
        return panes::stand_in::run().unwrap_or_else(|error| {
            eprintln!("modulo: {error}");
            ExitCode::FAILURE
        });
    }
    let done = match arguments::read(env::args().skip(1)) {
        Ok(Action::Version) => {
            println!("better-claude-helper {}", env!("CARGO_PKG_VERSION"));
            return ExitCode::SUCCESS;
        }
        Ok(Action::CloseLeftovers) => panes::close_leftovers(),
        Ok(Action::Chat(options)) => chat::run(options),
        Err(problem) => {
            eprintln!("{problem}\n{USAGE}");
            return ExitCode::from(2);
        }
    };
    match done {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            lines::write(&serde_json::json!({ "type": "failed", "message": error.to_string() }));
            eprintln!("{error}");
            ExitCode::FAILURE
        }
    }
}
