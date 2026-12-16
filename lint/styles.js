import { globSync, readFileSync } from "node:fs";

import { tokenize, tokenTypes } from "css-tree";

for (const file of globSync(["src/**/*.css", "public/**/*.css"])) {
  const source = readFileSync(file, "utf8");
  tokenize(source, (type, start) => {
    if (type !== tokenTypes.Comment) return;
    const line = source.slice(0, start).split("\n").length;
    console.error(`${file}:${line}: Remove this comment from app source. [moonberry/no-comments]`);
    process.exitCode = 1;
  });
}
