use std::process::{Command, Output};

fn helper(args: &[&str]) -> Output {
    Command::new(env!("CARGO_BIN_EXE_better-claude-helper"))
        .args(args)
        .output()
        .unwrap()
}

#[test]
fn prints_its_version() {
    let output = helper(&["--version"]);

    assert!(output.status.success());
    assert!(output.stdout.starts_with(b"better-claude-helper "));
}

#[test]
fn rejects_unknown_arguments() {
    assert_eq!(helper(&["--nope"]).status.code(), Some(2));
}
