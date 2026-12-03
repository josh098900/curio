"""Which lines of a Bash command the shell runs as commands, shared by the guard hooks.

A here-document's text is data for the command reading it, such as a script for python3, a file's
contents for cat or a commit message for git, so a hook needn't read it as commands. That holds
only when nothing in the command could run the text after all, so the text is skipped only when
all of these are true:
- its `<<` is outside quotes, where bash reads it as a here-document, and isn't a here-string's;
- the command it's given to only reads data (DATA_READERS);
- nothing on that line pipes it on (`|`);
- no command anywhere in the Bash call is a shell, a launcher or a script run by its path, which
  could run a file the here-document wrote.
Otherwise every line counts as a command, here-document text included.
"""

import os
import re

DATA_READERS = {"cat", "tee", "python", "python3", "node", "git", "gh"}
# Anything that runs other text or other commands: shells, `.` and `source`, and launchers.
RUNNERS = {
    "bash", "sh", "zsh", "dash", "ksh", "csh", "tcsh", "fish", "source", ".", "eval", "exec",
    "sudo", "su", "env", "xargs", "parallel", "nohup", "time", "command", "watch",
}
SEPARATORS = set(";&|()")
HEREDOC = re.compile(r"<<(-?)\s*(['\"]?)([A-Za-z_][\w.-]*)\2")
ASSIGNMENT = re.compile(r"\w+=.*")
REDIRECT = re.compile(r"\d*(?:<<?-?|>>?\|?|&>>?)(.*)")


def unquoted(line):
    """The positions of the line's characters that are outside quotes, each with its character. The
    text inside `$( )` is outside quotes again, even within double quotes, and its `$(` counts as a
    separator, since a new command starts there."""
    found, stack, i = {}, [], 0
    while i < len(line):
        c, top = line[i], stack[-1] if stack else None
        if top == "'":
            if c == "'":
                stack.pop()
        elif top == '"':
            if c == "\\":
                i += 1
            elif c == '"':
                stack.pop()
            elif line.startswith("$(", i):
                stack.append("$(")
                found[i + 1] = "("
                i += 1
        elif c == "\\":
            i += 1
        elif c in "'\"":
            stack.append(c)
        elif line.startswith("$(", i):
            stack.append("$(")
            found[i + 1] = "("
            i += 1
        elif c == ")" and top == "$(":
            stack.pop()
            found[i] = ")"
        else:
            found[i] = c
        i += 1
    return found


def segment_words(line, outside=None):
    """Each simple command on the line, as (start, words), split at unquoted ; & | ( )."""
    outside = unquoted(line) if outside is None else outside
    cuts = sorted(i for i, c in outside.items() if c in SEPARATORS)
    for a, b in zip([-1] + cuts, cuts + [len(line)]):
        yield a + 1, line[a + 1 : b].split()


def command_word(words):
    """The command a simple command runs, as written: its first word after assignments and
    redirections, or "" for none."""
    words = list(words)
    while words:
        word = words.pop(0)
        if ASSIGNMENT.fullmatch(word):
            continue
        redirect = REDIRECT.fullmatch(word)
        if redirect:
            if not redirect.group(1) and words:
                words.pop(0)  # a bare `>` or `<<` takes the next word as its target
            continue
        return word
    return ""


def openers(line):
    """The here-documents a line opens: (delimiter, strip_tabs, command, piped), in order."""
    outside = unquoted(line)
    found = []
    for match in HEREDOC.finditer(line):
        at = match.start()
        if at not in outside or at + 1 not in outside or (at > 0 and line[at - 1] == "<"):
            continue  # inside quotes, or a here-string's `<<<`
        start = max((i for i, c in outside.items() if i < at and c in SEPARATORS), default=-1) + 1
        command = os.path.basename(command_word(line[start:at].split()))
        piped = any(c == "|" and i > at for i, c in outside.items())
        found.append((match.group(3), match.group(1) == "-", command, piped))
    return found


def command_lines(command):
    """The command's lines that the shell runs as commands, here-document text left out only where
    it can't be run (see the module's notes). Delimiter lines are left out too."""
    lines = command.splitlines()
    kinds, pending = [], []
    for line in lines:
        if pending:
            delimiter, strip_tabs, _, _ = pending[0]
            if (line.lstrip("\t") if strip_tabs else line) == delimiter:
                kinds.append(("end", None))
                pending.pop(0)
            else:
                kinds.append(("text", pending[0]))
            continue
        kinds.append(("command", None))
        pending.extend(openers(line))
    runs_text = any(
        os.path.basename(word) in RUNNERS or "/" in word
        for (kind, _), line in zip(kinds, lines)
        if kind == "command"
        for word in (command_word(words) for _, words in segment_words(line))
    )
    for (kind, opener), line in zip(kinds, lines):
        if kind == "end":
            continue
        if kind == "text":
            _, _, reader, piped = opener
            if not runs_text and not piped and reader in DATA_READERS:
                continue
        yield line
