import { cpSync, lstatSync } from "node:fs";

const [source, destination] = process.argv.slice(2);
if (!source || !destination) throw Error("Expected source and destination paths.");
cpSync(source, destination, {
  recursive: true,
  force: false,
  errorOnExist: true,
  filter(entry) {
    const info = lstatSync(entry);
    if (!info.isFile() && !info.isDirectory()) throw Error("The package contains a link or special file.");
    return true;
  },
});
