// The pictures in a log of the "Android app" run's phone job (see .github/workflows/android.yml), as files.
//   gh api repos/<owner>/<repo>/actions/jobs/<id>/logs > log.txt && node test/android-pictures.mjs log.txt dir
import fs from 'node:fs';
import path from 'node:path';

const [log, dir] = process.argv.slice(2);
const files = {};
for (const line of fs.readFileSync(log, 'utf8').split('\n')) {
  const m = line.match(/ PICTURE ([\w.-]+\.jpg) ([\w+/=]+)\s*$/);
  if (m) files[m[1]] = (files[m[1]] || '') + m[2];
}
fs.mkdirSync(dir, { recursive: true });
for (const [name, data] of Object.entries(files)) fs.writeFileSync(path.join(dir, path.basename(name)), Buffer.from(data, 'base64'));
console.log(Object.keys(files).join('\n') || 'no pictures in this log');
