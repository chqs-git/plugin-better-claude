#!/bin/sh
# Plays a recorded session: lines with "> " wait for input, the others are what Claude said.
name=approval
case "$*" in
*"--resume gone"*) name=gone ;;
*--resume*) name=resume ;;
esac
name=${RECORDING:-$name}
printf '%s' "$*" | tr '\n' ' ' >>"$RECEIVED/arguments"
echo >>"$RECEIVED/arguments"
echo "$HC_TERMINAL_ID" >"$RECEIVED/terminal"
[ -z "$PANE_COMMANDS" ] || sh -c "$PANE_COMMANDS"
exec 3<"$RECORDINGS/$name.txt"
while IFS= read -r line <&3; do
    case "$line" in
    '> '*)
        IFS= read -r input || exit 0
        printf '%s\n' "$input" >>"$RECEIVED/$name"
        ;;
    *) printf '%s\n' "$line" ;;
    esac
done
[ -z "$STAY" ] || cat >/dev/null
