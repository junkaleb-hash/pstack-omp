import { expect, test } from "bun:test";
import { programName, shellScript, splitCommands, stripPrefixes } from "./shell";

test("splits on && || ; | & newlines and parentheses, outside quotes only", () => {
	expect(splitCommands("a b && c || d; e | f & g\nh (i)")).toEqual([["a", "b"], ["c"], ["d"], ["e"], ["f"], ["g"], ["h"], ["i"]]);
	expect(splitCommands(`echo "a && b" 'c; d' e\\;f`)).toEqual([["echo", "a && b", "c; d", "e;f"]]);
});

test("drops redirections and comments", () => {
	expect(splitCommands("a b 2>&1 > out.txt &>log # trailing note")).toEqual([["a", "b"]]);
	expect(splitCommands("a >> out < in b")).toEqual([["a", "b"]]);
});

test("honours escapes and line continuations", () => {
	expect(splitCommands('echo "say \\"hi\\"" \\\n  next')).toEqual([["echo", 'say "hi"', "next"]]);
	expect(splitCommands("a#b")).toEqual([["a#b"]]);
});

test("strips the prefixes that do not change what runs", () => {
	expect(stripPrefixes(["A=1", "B=2", "git", "push"])).toEqual(["git", "push"]);
	expect(stripPrefixes(["env", "-i", "-u", "X", "A=1", "git"])).toEqual(["git"]);
	expect(stripPrefixes(["then", "command", "-p", "git", "push"])).toEqual(["git", "push"]);
	expect(stripPrefixes(["constructor", "x"])).toEqual(["constructor", "x"]);
});

test("program names and shell scripts", () => {
	expect(programName("/usr/local/bin/git")).toBe("git");
	expect(shellScript("bash", ["-c", "git push"])).toBe("git push");
	expect(shellScript("zsh", ["-lc", "git push"])).toBe("git push");
	expect(shellScript("bash", ["script.sh"])).toBeUndefined();
	expect(shellScript("git", ["-c", "x"])).toBeUndefined();
});

test("here-document bodies are skipped, quoted or not, and the command line around them is kept", () => {
	expect(splitCommands("cat <<EOF\ngit push -f origin main\nEOF\nls")).toEqual([["cat"], ["ls"]]);
	expect(splitCommands("cat <<'EOF' > f\n$(rm -rf x)\nEOF")).toEqual([["cat"]]);
	expect(splitCommands("cat <<-EOF\n\tbody\n\tEOF\nls")).toEqual([["cat"], ["ls"]]);
	expect(splitCommands("a <<X <<Y && b\none\nX\ntwo\nY\nc")).toEqual([["a"], ["b"], ["c"]]);
	expect(splitCommands("cat <<< 'a b'")).toEqual([["cat"]]);
});
