import { describe, expect, test } from "bun:test";
import { classifyCommand, DEFAULT_PROTECTED, type GitFacts, type PushTarget } from "./policy";

const FEATURE: GitFacts = { currentBranch: "feature/x", defaultBranch: "develop", protectedBranches: DEFAULT_PROTECTED };
const ON_MAIN: GitFacts = { ...FEATURE, currentBranch: "main" };
const ON_DEVELOP: GitFacts = { ...FEATURE, currentBranch: "develop" };
const UNKNOWN: GitFacts = { protectedBranches: DEFAULT_PROTECTED };

const rule = (command: string, facts: GitFacts = FEATURE) => classifyCommand(command, facts)?.rule;

describe("force-push to a protected branch", () => {
	test.each([
		"git push -f origin main",
		"git push --force origin main",
		"git push --force-with-lease origin main",
		"git push --force-with-lease=main origin main",
		"git push --force-with-lease=main:abc123 origin main",
		"git push --force-if-includes --force origin main",
		"git push origin main --force",
		"git push -fu origin main",
		"git push -uf origin main",
		"git push origin +main",
		"git push origin +HEAD:main",
		"git push -f origin HEAD:main",
		"git push -f origin HEAD:refs/heads/main",
		"git push -f origin feature/x:master",
		"git push -f origin trunk",
		"git push -f origin develop",
		"git push -f origin feature/x main",
		"git push origin feature/x +main",
		"git push -f --all origin",
		"git push --mirror origin",
		"git push --mirror",
		"git push -f -- origin main",
		"git push --repo=origin -f main",
		"git push -o ci.skip -f origin main",
	])("%s", (command) => {
		expect(rule(command)).toBe("force-push");
	});

	test("no refspec means the current branch", () => {
		expect(rule("git push -f", ON_MAIN)).toBe("force-push");
		expect(rule("git push --force origin", ON_MAIN)).toBe("force-push");
		expect(rule("git push -f origin HEAD", ON_MAIN)).toBe("force-push");
		expect(rule("git push -f", ON_DEVELOP)).toBe("force-push");
		expect(rule("git push -f", FEATURE)).toBeUndefined();
		expect(rule("git push -f origin HEAD", FEATURE)).toBeUndefined();
	});

	test("the remote's default branch is protected too", () => {
		expect(rule("git push -f origin develop", FEATURE)).toBe("force-push");
		expect(rule("git push -f origin feature/x", FEATURE)).toBeUndefined();
	});

	test("an unknown current branch or destination cannot be cleared", () => {
		expect(rule("git push -f", UNKNOWN)).toBe("force-push");
		expect(rule("git push -f origin HEAD", UNKNOWN)).toBe("force-push");
		expect(rule("git push -f origin main", UNKNOWN)).toBe("force-push");
		expect(rule("git push -f origin $BRANCH")).toBe("force-push");
		expect(rule("git push -f origin 'refs/heads/*:refs/heads/*'")).toBe("force-push");
	});
});

describe("deleting a protected remote branch", () => {
	test.each([
		"git push origin :main",
		"git push origin :master",
		"git push origin :refs/heads/main",
		"git push origin --delete main",
		"git push --delete origin main",
		"git push -d origin main",
		"git push origin -d trunk",
		"git push origin --delete refs/heads/main",
		"git push -f origin :main",
	])("%s", (command) => {
		expect(rule(command)).toBe("delete-remote-branch");
	});

	test("deleting other branches is fine", () => {
		expect(rule("git push origin :feature/x")).toBeUndefined();
		expect(rule("git push origin --delete feature/x")).toBeUndefined();
		expect(rule("git push -d origin old-branch")).toBeUndefined();
	});
});

describe("gh repo delete", () => {
	test.each(["gh repo delete", "gh repo delete owner/name --yes", "/opt/homebrew/bin/gh repo delete x"])("%s", (command) => {
		expect(rule(command)).toBe("repo-delete");
	});
});

describe("not on the list", () => {
	test.each([
		"git push",
		"git push origin main",
		"git push origin feature/x",
		"git push -u origin feature/x",
		"git push --force origin feature/x",
		"git push --force-with-lease origin feature/x",
		"git push -f origin HEAD:feature/x",
		"git push origin +feature/x",
		"git push --force-if-includes origin main",
		"git push --all origin",
		"git push --tags",
		"git push origin v1.0",
		"git push --force-with-lease origin refs/heads/feature/x",
		'echo "git push -f origin main"',
		"echo 'gh repo delete x'",
		"git log --all",
		"git status && git diff",
		"git commit -m 'git push -f origin main'",
		"git pull --force origin main",
		"git fetch -f origin main",
		"git branch -D main",
		"gh repo view",
		"gh repo clone owner/name",
		"gh pr create --title 'repo delete'",
		"grep -rn 'git push -f' .",
		"git push -f origin feature/x 2>&1",
		"ls # git push -f origin main",
		"",
	])("%s", (command) => {
		expect(classifyCommand(command, FEATURE)).toBeUndefined();
	});
});

describe("command shapes", () => {
	test.each([
		["git -C /repo push -f origin main", "force-push"],
		["git -c user.name=x push -f origin main", "force-push"],
		["git --no-pager push -f origin main", "force-push"],
		["git -C a -C b push -f origin main", "force-push"],
		["FOO=1 git push -f origin main", "force-push"],
		["FOO=1 BAR='a b' git push -f origin main", "force-push"],
		["env GIT_SSH_COMMAND=ssh git push -f origin main", "force-push"],
		["env -u HOME git push -f origin main", "force-push"],
		["command git push -f origin main", "force-push"],
		["exec git push -f origin main", "force-push"],
		["/usr/bin/git push -f origin main", "force-push"],
		["'git' push -f origin main", "force-push"],
		['git push -f origin "main"', "force-push"],
		["git push -f origin 'HEAD:main'", "force-push"],
		["git push -f origin main 2>&1", "force-push"],
		["git push -f origin main > /dev/null", "force-push"],
		["git push -f origin main &>/dev/null", "force-push"],
		["npm test && git push -f origin main", "force-push"],
		["npm test || git push -f origin main", "force-push"],
		["npm test; git push -f origin main", "force-push"],
		["npm test | tee x\ngit push -f origin main", "force-push"],
		["sleep 1 & git push -f origin main", "force-push"],
		["(git push -f origin main)", "force-push"],
		["echo $(git push -f origin main)", "force-push"],
		["if true; then git push -f origin main; fi", "force-push"],
		["bash -c 'git push -f origin main'", "force-push"],
		["sh -lc \"git push -f origin main\"", "force-push"],
		["eval git push -f origin main", "force-push"],
		["bash -c \"bash -c 'git push -f origin main'\"", "force-push"],
		["true && gh repo delete x --yes", "repo-delete"],
		["git -C /repo push origin :main", "delete-remote-branch"],
		["git push \\\n  -f origin main", "force-push"],
	])("%s", (command, expected) => {
		expect(rule(command)).toBe(expected);
	});

	test("cd before a push is not followed", () => {
		// The push is judged against the facts supplied for the call's own directory.
		expect(rule("cd other && git push -f", FEATURE)).toBeUndefined();
		expect(rule("cd other && git push -f", ON_MAIN)).toBe("force-push");
	});

	test("quoted separators do not split a command", () => {
		expect(rule("git commit -m 'a; git push -f origin main'")).toBeUndefined();
		expect(rule('echo "a && git push -f origin main"')).toBeUndefined();
	});

	test("the first offending command wins and carries a summary", () => {
		const hit = classifyCommand("git push origin feature/x && git push -f origin main && gh repo delete x", FEATURE);
		expect(hit?.rule).toBe("force-push");
		expect(hit?.summary).toContain("main");
	});
});

describe("facts", () => {
	test("-C directories and the remote reach the resolver; pushes that cannot overwrite skip it", () => {
		const calls: PushTarget[] = [];
		const resolver = (target: PushTarget) => {
			calls.push(target);
			return FEATURE;
		};
		classifyCommand("git push origin main", resolver);
		classifyCommand("git push -u origin feature/x", resolver);
		classifyCommand("git status", resolver);
		classifyCommand("git push -n -f origin main", resolver);
		expect(calls).toEqual([]);
		classifyCommand("git -C a -C b push -f upstream main", resolver);
		expect(calls).toEqual([{ remote: "upstream", dirs: ["a", "b"] }]);
		classifyCommand("git push -f", resolver);
		expect(calls[1]).toEqual({ dirs: [] });
	});

	test("a push without a refspec is always looked up: the config may force it", () => {
		const calls: PushTarget[] = [];
		classifyCommand("git push", (target) => (calls.push(target), FEATURE));
		expect(calls).toHaveLength(1);
	});
});

describe("where git sends a push that names no refspec", () => {
	const withFacts = (extra: Partial<GitFacts>): GitFacts => ({ ...FEATURE, ...extra });

	test("push.default current / simple use the current branch", () => {
		expect(rule("git push -f", withFacts({ pushDefault: "current" }))).toBeUndefined();
		expect(rule("git push -f", withFacts({ pushDefault: "simple", currentBranch: "main" }))).toBe("force-push");
		expect(rule("git push -f", withFacts({ pushDefault: "current", currentBranch: "main" }))).toBe("force-push");
	});

	test("push.default upstream follows branch.<current>.merge, not the current branch", () => {
		expect(rule("git push -f", withFacts({ pushDefault: "upstream", upstreamMerge: "refs/heads/main" }))).toBe("force-push");
		expect(rule("git push -f", withFacts({ pushDefault: "tracking", upstreamMerge: "refs/heads/main" }))).toBe("force-push");
		expect(rule("git push -f", withFacts({ pushDefault: "upstream", currentBranch: "main", upstreamMerge: "refs/heads/feature/x" }))).toBeUndefined();
		// No upstream: git refuses to push.
		expect(rule("git push -f", withFacts({ pushDefault: "upstream" }))).toBeUndefined();
	});

	test("push.default nothing pushes nothing; matching updates every same-named branch", () => {
		expect(rule("git push -f", withFacts({ pushDefault: "nothing", currentBranch: "main" }))).toBeUndefined();
		expect(rule("git push -f", withFacts({ pushDefault: "matching" }))).toBe("force-push");
		expect(rule("git push", withFacts({ pushDefault: "matching" }))).toBeUndefined();
		expect(rule("git push -f", withFacts({ pushDefault: "somethingelse" }))).toBe("force-push");
	});

	test("remote.<name>.push replaces push.default, and a `+` in it forces a plain push", () => {
		const to = (...remotePush: string[]) => withFacts({ remotePush, pushDefault: "nothing" });
		expect(rule("git push", to("refs/heads/feature/x:refs/heads/main"))).toBeUndefined();
		expect(rule("git push -f", to("refs/heads/feature/x:refs/heads/main"))).toBe("force-push");
		expect(rule("git push", to("+refs/heads/feature/x:refs/heads/main"))).toBe("force-push");
		expect(rule("git push", to("+refs/heads/feature/x:refs/heads/feature/x"))).toBeUndefined();
		expect(rule("git push", to("+refs/heads/*:refs/heads/*"))).toBe("force-push");
		expect(rule("git push", to("+:"))).toBe("force-push");
		expect(rule("git push", to(":main"))).toBe("delete-remote-branch");
		expect(rule("git push origin", to("+refs/heads/feature/x:refs/heads/main"))).toBe("force-push");
	});

	test("an explicit refspec ignores the config", () => {
		const forcing = withFacts({ remotePush: ["+refs/heads/*:refs/heads/*"], pushDefault: "matching" });
		expect(rule("git push origin feature/x", forcing)).toBeUndefined();
	});

	test("unreadable config cannot clear a forced plain push", () => {
		expect(rule("git push -f", withFacts({ configUnreadable: true }))).toBe("force-push");
		expect(rule("git push", withFacts({ configUnreadable: true }))).toBeUndefined();
	});

	test("the matching refspec `:` updates every same-named branch", () => {
		expect(rule("git push origin :")).toBeUndefined();
		expect(rule("git push -f origin :")).toBe("force-push");
		expect(rule("git push origin +:")).toBe("force-push");
		expect(rule("git push --force-with-lease origin :")).toBe("force-push");
	});
});

describe("a remote default branch that could not be verified", () => {
	const NO_DEFAULT: GitFacts = { ...FEATURE, defaultBranch: undefined, remote: "origin" };

	test("forced pushes and deletes need confirmation whatever the branch", () => {
		expect(rule("git push -f origin feature/x", NO_DEFAULT)).toBe("force-push");
		expect(rule("git push --force-with-lease origin feature/x", NO_DEFAULT)).toBe("force-push");
		expect(rule("git push origin +feature/x", NO_DEFAULT)).toBe("force-push");
		expect(rule("git push -f", NO_DEFAULT)).toBe("force-push");
		expect(rule("git push origin :old-branch", NO_DEFAULT)).toBe("delete-remote-branch");
		expect(rule("git push -d origin old-branch", NO_DEFAULT)).toBe("delete-remote-branch");
	});

	test("the summary says why", () => {
		expect(classifyCommand("git push -f origin feature/x", NO_DEFAULT)?.summary).toContain("refs/remotes/origin/HEAD");
	});

	test("ordinary pushes are left alone", () => {
		expect(rule("git push origin feature/x", NO_DEFAULT)).toBeUndefined();
		expect(rule("git push -u origin feature/x", NO_DEFAULT)).toBeUndefined();
		expect(rule("git push", NO_DEFAULT)).toBeUndefined();
	});
});

describe("not a write", () => {
	test.each([
		"git push --dry-run -f origin main",
		"git push -n --force origin main",
		"git push -nf origin main",
		"git push --dry-run origin :main",
		"git push --dry-run --mirror",
	])("%s", (command) => {
		expect(rule(command)).toBeUndefined();
	});

	test("--no-dry-run cancels an earlier --dry-run", () => {
		expect(rule("git push --dry-run --no-dry-run -f origin main")).toBe("force-push");
	});
});

describe("here-documents are data", () => {
	test.each([
		"cat <<EOF\ngit push -f origin main\nEOF",
		"cat <<'EOF'\ngit push -f origin main\nEOF",
		'cat <<"EOF"\ngit push -f origin main\nEOF',
		"cat <<-EOF\n\tgit push -f origin main\n\tEOF",
		"cat << EOF > notes.txt\ngit push -f origin main\ngh repo delete x\nEOF\n",
		"git commit -F- <<EOF\ngh repo delete x\nEOF",
		"cat <<EOF\ngit push -f origin main\n",
		"cat <<A <<B\ngit push -f origin main\nA\ngh repo delete x\nB",
		'cat <<< "git push -f origin main"',
	])("%s", (command) => {
		expect(rule(command)).toBeUndefined();
	});

	test("commands before, after and on the line of a here-doc still count", () => {
		expect(rule("cat <<EOF\nbody\nEOF\ngit push -f origin main")).toBe("force-push");
		expect(rule("git push -f origin main <<EOF\nbody\nEOF")).toBe("force-push");
		expect(rule("cat <<EOF && git push -f origin main\nbody\nEOF")).toBe("force-push");
		expect(rule("cat <<'EOF'\nEOF\ngh repo delete x")).toBe("repo-delete");
		expect(rule("cat <<-EOF\n\tEOF\ngh repo delete x")).toBe("repo-delete");
	});
});

describe("the command word is judged after parsing", () => {
	test.each([
		"g'i't push -f origin main",
		"g\\it push -f origin main",
		'gi""t push -f origin main',
		'"git" "push" -f origin main',
		"git \\\npush -f origin main",
		"'gh' repo 'delete' x",
	])("%s", (command) => {
		expect(classifyCommand(command, FEATURE)).toBeDefined();
	});
});
