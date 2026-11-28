/**
 * A small shell command splitter for the policy classifier. It is not a shell: it splits one command line into simple commands,
 * honours quotes and backslashes, drops redirections and comments, and strips the prefixes that do not change what runs
 * (env assignments, `command`, `env`, `exec`, ...). Anything it cannot see through (variable expansion, `$( )` inside double
 * quotes, heredoc bodies, aliases) stays opaque; callers must fail safe on the words they do get.
 */

const REDIRECT = /^\d*(&?>>?|<<?<?|>&|<&|>\|)/;
const REDIRECT_ONLY = /^\d*(&?>>?|<<?<?|>&|<&|>\|)$/;
const ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=/;
// Words that open or continue a compound command and are followed by the command that actually runs.
const LEADING: Record<string, true> = { "!": true, "{": true, "}": true, if: true, then: true, else: true, elif: true, do: true, while: true, until: true };
// Prefix commands that run the next word, with options that never take a value (or take one handled below).
const WRAPPERS: Record<string, true> = { command: true, builtin: true, exec: true, nohup: true, time: true };
const SHELLS: Record<string, true> = { bash: true, sh: true, zsh: true, dash: true, ksh: true };
// `env` options that take a separate value.
const ENV_VALUE: Record<string, true> = { "-u": true, "--unset": true, "-C": true, "--chdir": true, "-S": true, "--split-string": true };

interface Heredoc {
	delimiter: string;
	/** `<<-`: leading tabs are stripped from the closing line. */
	stripTabs: boolean;
	/** Index just past the delimiter word. */
	end: number;
}

/** Reads `[-]<delimiter>` after a `<<`; the delimiter may be quoted (`'EOF'`, `"EOF"`, `\EOF`), which only changes expansion, not where the body ends. */
function readHeredocStart(command: string, from: number): Heredoc {
	let i = from;
	const stripTabs = command[i] === "-";
	if (stripTabs) i++;
	while (command[i] === " " || command[i] === "\t") i++;
	let delimiter = "";
	for (; i < command.length && !/[\s;|&()<>]/.test(command[i]); i++) {
		const c = command[i];
		if (c === "'" || c === '"') {
			const end = command.indexOf(c, i + 1);
			const stop = end < 0 ? command.length : end;
			delimiter += command.slice(i + 1, stop);
			i = stop;
		} else if (c === "\\") delimiter += command[++i] ?? "";
		else delimiter += c;
	}
	return { delimiter, stripTabs, end: i };
}

/** The index after the bodies of the here-docs opened on the line that just ended; `from` is the start of the first body. A body with no closing line runs to the end. */
function skipHeredocBodies(command: string, from: number, heredocs: Heredoc[]): number {
	let pos = from;
	for (const { delimiter, stripTabs } of heredocs) {
		while (pos < command.length) {
			const lineEnd = command.indexOf("\n", pos);
			const stop = lineEnd < 0 ? command.length : lineEnd;
			const line = command.slice(pos, stop).replace(/\r$/, "");
			pos = stop + 1;
			if ((stripTabs ? line.replace(/^\t+/, "") : line) === delimiter) break;
		}
	}
	return Math.min(pos, command.length);
}

/**
 * Splits on `&&`, `||`, `;`, `|`, `&`, newlines and parentheses (unquoted); returns each simple command's words.
 * Quoted text stays inside its word, so `echo "git push -f origin main"` is one `echo` with one argument.
 */
export function splitCommands(command: string): string[][] {
	const commands: string[][] = [];
	let words: string[] = [];
	let word = "";
	let started = false;
	let quoted = false;
	let skipNext = false;

	const endWord = () => {
		if (!started) return;
		if (skipNext) skipNext = false;
		else if (!quoted && REDIRECT.test(word)) skipNext = REDIRECT_ONLY.test(word);
		else words.push(word);
		word = "";
		started = false;
		quoted = false;
	};
	const endCommand = () => {
		endWord();
		skipNext = false;
		if (words.length > 0) commands.push(words);
		words = [];
	};

	let heredocs: Heredoc[] = [];
	for (let i = 0; i < command.length; i++) {
		const c = command[i];
		if (c === "'") {
			const end = command.indexOf("'", i + 1);
			const stop = end < 0 ? command.length : end;
			word += command.slice(i + 1, stop);
			started = quoted = true;
			i = stop;
		} else if (c === '"') {
			started = quoted = true;
			for (i++; i < command.length && command[i] !== '"'; i++) {
				if (command[i] === "\\" && i + 1 < command.length && '"\\$`\n'.includes(command[i + 1])) i++;
				if (command[i] !== "\n" || command[i - 1] !== "\\") word += command[i];
			}
		} else if (c === "\\") {
			if (command[i + 1] === "\n") i++;
			else if (i + 1 < command.length) {
				word += command[++i];
				started = true;
			}
		} else if (c === "<" && command[i + 1] === "<" && command[i + 2] !== "<") {
			// A here-doc: its body is data for the command, never a command line. Quoted or not, it is skipped.
			endWord();
			const heredoc = readHeredocStart(command, i + 2);
			heredocs.push(heredoc);
			i = heredoc.end - 1;
		} else if (c === "#" && !started) {
			while (i + 1 < command.length && command[i + 1] !== "\n") i++;
		} else if (c === " " || c === "\t" || c === "\r") {
			endWord();
		} else if (c === "\n" || c === ";" || c === "(" || c === ")") {
			endCommand();
			if (c === "\n" && heredocs.length > 0) {
				i = skipHeredocBodies(command, i + 1, heredocs) - 1;
				heredocs = [];
			}
		} else if (c === "|") {
			endCommand();
			if (command[i + 1] === "|" || command[i + 1] === "&") i++;
		} else if (c === "&") {
			// `2>&1`, `>&2` and `&>file` are redirections; every other `&` ends a command.
			if (command[i + 1] === "&") {
				endCommand();
				i++;
			} else if (/[<>]$/.test(word) || command[i + 1] === ">") {
				word += c;
				started = true;
			} else endCommand();
		} else {
			word += c;
			started = true;
		}
	}
	endCommand();
	return commands;
}

/** The command a simple command runs, with env assignments, compound-command keywords and wrapper prefixes removed. */
export function stripPrefixes(words: string[]): string[] {
	let rest = words;
	while (rest.length > 0) {
		const [head] = rest;
		if (ASSIGNMENT.test(head) || Object.hasOwn(LEADING, head)) rest = rest.slice(1);
		else if (Object.hasOwn(WRAPPERS, head)) {
			rest = rest.slice(1);
			while (rest[0]?.startsWith("-")) rest = rest.slice(1);
		} else if (head === "env") {
			rest = rest.slice(1);
			while (rest.length > 0 && (rest[0].startsWith("-") || ASSIGNMENT.test(rest[0]))) {
				if (rest[0] === "--") {
					rest = rest.slice(1);
					break;
				}
				rest = rest.slice(Object.hasOwn(ENV_VALUE, rest[0]) ? 2 : 1);
			}
		} else break;
	}
	return rest;
}

/** The program name of a command word: `/usr/bin/git` -> `git`. */
export function programName(word: string): string {
	return word.slice(word.lastIndexOf("/") + 1);
}

/** The script a `bash -c <script>` style command runs, or undefined when this is not one. */
export function shellScript(program: string, args: string[]): string | undefined {
	if (!Object.hasOwn(SHELLS, program)) return undefined;
	for (let i = 0; i < args.length; i++) {
		if (!args[i].startsWith("-")) return undefined;
		if (/^-[A-Za-z]*c[A-Za-z]*$/.test(args[i])) return args[i + 1];
	}
	return undefined;
}
