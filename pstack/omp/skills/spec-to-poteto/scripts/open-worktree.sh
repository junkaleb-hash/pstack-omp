#!/bin/bash
# Open a worktree, sync local-only rules, launch a new Tern tab with OMP running <instruction>,
# and attach a detached zero-token watchdog to wake the main pane to verify the work on completion (merging waits for the user).
# Usage: open-worktree.sh --name <slug> --label <tab-label> [--profile <name>] [--no-watch]
#   [--main-pane <id>] [--watch-poll <sec>] [--watch-confirm <n>] [--watch-settle <sec>] -- <instruction>
set -euo pipefail

name="" label="" profile="default" watch=1 main_pane="${TERN_PANE:-}"
watch_poll="" watch_confirm="" watch_settle="" watch_startup_grace=""
while [ $# -gt 0 ]; do
	case "$1" in
		--name) name="$2"; shift 2 ;;
		--label) label="$2"; shift 2 ;;
		--profile) profile="$2"; shift 2 ;;
		--no-watch) watch=0; shift ;;
		--main-pane) main_pane="$2"; shift 2 ;;
		--watch-poll) watch_poll="$2"; shift 2 ;;
		--watch-confirm) watch_confirm="$2"; shift 2 ;;
		--watch-settle) watch_settle="$2"; shift 2 ;;
		--watch-startup-grace) watch_startup_grace="$2"; shift 2 ;;
		--) shift; break ;;
		*) echo "open-worktree: unknown flag $1" >&2; exit 2 ;;
	esac
done

[ -n "$name" ] && [ -n "$label" ] && [ $# -gt 0 ] || {
	echo "usage: open-worktree.sh --name <slug> --label <tab-label> [--profile <name>] [--no-watch] -- <instruction>" >&2
	exit 2
}
instruction="$1"

# Check every dependency before anything is created, so a missing one leaves the repo untouched.
script_dir=$(cd "$(dirname "$0")" && pwd)
missing=()
for tool in git tern bun omp; do
	command -v "$tool" >/dev/null 2>&1 || missing+=("$tool")
done
[ -x /bin/zsh ] || missing+=("zsh (/bin/zsh)")
[ -f "$script_dir/tern-open" ] || missing+=("tern-open (expected next to this script)")
if [ "${#missing[@]}" -gt 0 ]; then
	echo "open-worktree: missing required tools: ${missing[*]}" >&2
	exit 1
fi
[ -n "${TERN_PANE:-}" ] || { echo "open-worktree: not inside a Tern pane (TERN_PANE is empty)" >&2; exit 1; }

repo=$(git rev-parse --show-toplevel)
cd "$repo"

wt="$repo/worktrees/$name"
if [ -e "$wt" ] || git show-ref --verify --quiet "refs/heads/$name"; then
	echo "open-worktree: worktrees/$name or branch '$name' already exists" >&2
	exit 1
fi

# Ensure /worktrees/ is ignored without dirtying tracked .gitignore.
exclude_file=$(git rev-parse --git-path info/exclude)
mkdir -p "$(dirname "$exclude_file")"
touch "$exclude_file"
git check-ignore -q "worktrees/$name" || printf '\n/worktrees/\n' >> "$exclude_file"

base=$(git branch --show-current)
git worktree add -b "$name" "$wt" HEAD >/dev/null 2>&1 || {
	echo "open-worktree: git worktree add failed" >&2
	exit 1
}
[ -z "$base" ] || git config "branch.$name.poteto-base" "$base"

# Sync skip-worktree files (such as local AGENTS.md) and untracked local rule files into the worktree.
synced=()
while IFS= read -r rel; do
	[ -n "$rel" ] || continue
	if [ -f "$repo/$rel" ]; then
		mkdir -p "$(dirname "$wt/$rel")"
		cp -p "$repo/$rel" "$wt/$rel"
		git -C "$wt" update-index --skip-worktree "$rel"
		synced+=("$rel (skip-worktree)")
	fi
done < <(git ls-files -v | awk '$1 == "S" { print substr($0, 3) }')

for candidate in ".omp/RULES.md" "AGENTS.md" "CLAUDE.md"; do
	if [ -f "$repo/$candidate" ] && ! git ls-files --error-unmatch "$candidate" >/dev/null 2>&1; then
		mkdir -p "$(dirname "$wt/$candidate")"
		cp -p "$repo/$candidate" "$wt/$candidate"
		synced+=("$candidate (local)")
	fi
done
if [ -d "$repo/docs/agents" ] && [ -z "$(git ls-files docs/agents)" ]; then
	mkdir -p "$wt/docs"
	cp -R "$repo/docs/agents" "$wt/docs/"
	synced+=("docs/agents/ (local)")
fi

started_at=$(date +%s)
omp_bin=$(command -v omp)
tern_open="$script_dir/tern-open"
omp_args=()
[ "$profile" = "default" ] || omp_args+=(--profile="$profile")
# Execution windows load this overlay when it exists, e.g. to re-enable rules the main config disables.
exec_config="$HOME/.omp/agent/exec-window.yml"
if [ -f "$exec_config" ]; then omp_args+=(--config "$exec_config"); else exec_config="none"; fi
omp_args+=("$instruction")
# A non-default profile runs its sync-config.ts (when present) before OMP starts.
sync_config=""
if [ "$profile" != "default" ] && [ -f "$HOME/.omp/profiles/$profile/sync-config.ts" ]; then
	sync_config="$HOME/.omp/profiles/$profile/sync-config.ts"
fi
pane=$(bash "$tern_open" --name "$label" --cwd "$wt" --expect "omp" -- /bin/zsh -lc 'sync=$1; shift; if [ -z "$sync" ] || bun "$sync"; then "$@"; fi; exec /bin/zsh -l' zsh "$sync_config" "$omp_bin" "${omp_args[@]}")

watch_pid="disabled"
watch_log="none"
if [ "$watch" -eq 1 ] && [ -n "$main_pane" ]; then
	watch_args=(
		--detach
		--name "$name"
		--worker-pane "$pane"
		--main-pane "$main_pane"
		--worktree "$wt"
		--repo "$repo"
		--started-at "$started_at"
	)
	[ -z "${PI_SESSION_FILE:-}" ] || watch_args+=(--main-jsonl "$PI_SESSION_FILE")
	[ -z "$watch_poll" ] || watch_args+=(--poll "$watch_poll")
	[ -z "$watch_confirm" ] || watch_args+=(--confirm "$watch_confirm")
	[ -z "$watch_settle" ] || watch_args+=(--settle "$watch_settle")
	[ -z "$watch_startup_grace" ] || watch_args+=(--startup-grace "$watch_startup_grace")
	watch_out=$(bun "$script_dir/watch-worktree.ts" "${watch_args[@]}")
	watch_pid=$(printf '%s\n' "$watch_out" | awk -F= '$1=="WATCH_PID"{print $2}')
	watch_log=$(printf '%s\n' "$watch_out" | awk -F= '$1=="WATCH_LOG"{print $2}')
fi

printf 'PANE=%s\nWORKTREE=%s\nBRANCH=%s\nBASE=%s\nHEAD=%s\nSYNCED=%s\nEXEC_CONFIG=%s\nMAIN_PANE=%s\nWATCH_PID=%s\nWATCH_LOG=%s\n' \
	"$pane" "$wt" "$name" "${base:-HEAD}" "$(git rev-parse --short HEAD)" "${synced[*]:-none}" "$exec_config" "${main_pane:-none}" "$watch_pid" "$watch_log"
