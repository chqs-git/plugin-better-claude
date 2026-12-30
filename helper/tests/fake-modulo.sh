#!/bin/sh
# Stands for the real `modulo pane`: $RECEIVED/panes holds the open panes, and $RECEIVED/<pane> what was submitted.
cd "$RECEIVED" || exit 1
echo "$* parent=$HC_TERMINAL_ID" >>calls
case "$2" in
open)
    case "$*" in
    *"--html - --place down"*) cat >question ;;
    *"--html -") cat >piped ;;
    esac
    case "$*" in
    *--html\ -*) row='"id":"p9","type":"html"' id=p9 ;;
    *--html*) row='"id":"p2","type":"html"' id=p2 ;;
    *hidden*) row='"id":"t7","type":"terminal","hidden_in":null' id=t7 ;;
    *) row='"id":"p3","type":"terminal"' id=p3 ;;
    esac
    echo "{$row}" >>panes
    echo "$id"
    ;;
list) cat panes ;;
wait)
    case "$3" in p3 | t7) exit 1 ;; esac
    # Each line is one submission.
    after=0
    [ "$4" != --after ] || after=$5
    until [ "$(cat "$3" 2>/dev/null | wc -l)" -gt "$after" ]; do
        grep -q "\"$3\"" panes || exit 1
        sleep 0.05
    done
    values=$(tail -n 1 "$3")
    [ "$4" = --after ] || { echo "$values"; exit; }
    echo "{\"submission\":$(cat "$3" | wc -l),\"values\":$values}"
    ;;
close) grep -v "\"$3\"" panes >left; mv left panes ;;
esac
