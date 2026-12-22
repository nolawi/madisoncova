// Shared by the scheduled checks that keep one GitHub issue up to date from a markdown report.
import fs from 'node:fs';
import path from 'node:path';

/** Take `--name value` out of the arguments; null when it is not there. */
export function flag(args, name) {
  const i = args.indexOf(name);
  return i >= 0 ? args.splice(i, 2)[1] : null;
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Write the report, or remove an old one when there is nothing to report (the workflow then closes the issue). */
export function writeReport(out, lines) {
  if (lines) {
    fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
    fs.writeFileSync(out, lines.join('\n') + '\n');
  } else if (fs.existsSync(out)) fs.rmSync(out);
}
