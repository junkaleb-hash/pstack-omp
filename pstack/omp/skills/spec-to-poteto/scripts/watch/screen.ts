// Heuristics over captured OMP screen text (`tern capture --surfaces`). All functions are pure.

// POSIX [[:space:]] as the old grep/awk patterns used it.
const SP = "[ \\t\\r\\n\\f\\v]";
const TURN_FOOTER = new RegExp(`^${SP}*[0-9][0-9a-zA-Z.hms]*${SP}+·${SP}.*this turn${SP}*$`);
const ASKING = new RegExp(`^${SP}*Waiting for your answer(…|\\.\\.\\.)?${SP}*$`);
const BUSY = new RegExp(
  `^${SP}*(●|bg_[0-9]+|Working…|Thinking…|Running|In background|Job bg_[0-9]+.*|Compacting(…|\\.\\.\\.)?)${SP}*$`,
);
const PICKER_HINTS = [
  new RegExp(`^${SP}*(↑/↓|Enter to select|Esc to cancel)`),
  /Enter to select.*Esc to cancel/,
  /↑\/↓.*Esc to cancel/,
];

/** Lines awk's `NF` keeps: anything with a non-blank character. */
function nonBlankLines(screen: string): string[] {
  return screen.split("\n").filter((line) => /[^ \t]/.test(line));
}

/**
 * Drop everything up to and including the last OMP turn footer among the final 12 non-blank lines,
 * so reply prose never triggers status checks. Without a footer, keep the last `fallbackLines` lines.
 */
export function postFooterTail(screen: string, fallbackLines = 4): string {
  const lines = nonBlankLines(screen);
  const n = lines.length;
  const windowStart = Math.max(0, n - 12);
  let lastFooter = -1;
  for (let i = windowStart; i < n; i++) if (TURN_FOOTER.test(lines[i])) lastFooter = i;
  const tail = lastFooter >= 0 ? lines.slice(lastFooter + 1) : lines.slice(Math.max(0, n - fallbackLines));
  return tail.join("\n");
}

/** A turn footer sits among the last 6 non-blank lines: the turn has finished. */
export function hasTurnFooter(screen: string): boolean {
  return nonBlankLines(screen).slice(-6).some((line) => TURN_FOOTER.test(line));
}

export function isAsking(text: string): boolean {
  return text !== "" && text.split("\n").some((line) => ASKING.test(line));
}

export function isBusy(text: string): boolean {
  return text !== "" && text.split("\n").some((line) => BUSY.test(line));
}

export function isPromptingOrBusy(text: string): boolean {
  if (text === "") return false;
  if (isAsking(text) || isBusy(text)) return true;
  return text.split("\n").some((line) => PICKER_HINTS.some((hint) => hint.test(line)));
}

/** True when `tag` is on screen, also when the terminal wrapped it across lines. */
export function screenContainsTag(screen: string, tag: string): boolean {
  return screen.includes(tag) || screen.replace(/[\r\n]/g, "").includes(tag);
}
