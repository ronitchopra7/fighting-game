import { mkdir, readFile, writeFile } from "node:fs/promises";

const publicRoot = new URL("./public/", import.meta.url);
const output = new URL("./dist/", import.meta.url);
const load = path => readFile(new URL(path, publicRoot));
const read = async path => (await load(path)).toString("utf8");
const inline = value => JSON.stringify(value).replaceAll("<", "\\u003c");
const dataUrl = (type, contents) => "data:" + type + ";base64," +
  Buffer.from(contents).toString("base64");
const alias = path => "break-signal/" + path;

const sources = [
  "vendor/three.module.min.mjs", "combat.mjs","movement.mjs", "keys.mjs", "sound.mjs","view.mjs", "game.mjs",
];
const imports = Object.fromEntries(await Promise.all(sources.map(async path => {
  let source = await read(path);
  const module = source.replace(/^import (.*) from "\.\/([^"]+)";$/gm, (line, clause, dependency) => {
    if (!sources.includes(dependency)) throw new Error("Missing practice module " + dependency);
    return 'import ' + clause + ' from "' + alias(dependency) + '";';
  });
  return [alias(path), dataUrl("text/javascript", module)];
})));

const [template, css, icon, arena, models, license] = await Promise.all([
  read("index.html"), read("style.css"), load("favicon.png"),
  read("art/arena.json"), read("art/models.json"), read("vendor/THREE-LICENSE.txt"),
]);

// Keep a single, generated copy for older servers with a fixed module allowlist.
const marker=/ {2}(?:<!-- movement-fallback -->|<script id="movement-fallback" type="application\/json">.*?<\/script>)/;
if(!marker.test(template)) throw new Error("Missing movement fallback slot");
const fallback=inline({imports:{"./movement.mjs":imports[alias("movement.mjs")],"./sound.mjs":imports[alias("sound.mjs")]}});
const hosted=template.replace(marker,()=> '  <script id="movement-fallback" type="application/json">'+fallback+'</script>');
if(hosted!==template) await writeFile(new URL("index.html",publicRoot),hosted);
const html = template.replace(marker,"")
  .replaceAll("./favicon.png", dataUrl("image/png", icon))
  .replace('<link rel="stylesheet" href="./style.css">', () => "<style>\n" + css + "\n</style>")
  .replace('import("./game.mjs")', 'import("break-signal/game.mjs")')
  .replace('<script id="game-boot">', () => [
    '<script id="practice-data" type="application/json">' +
      inline({ arena: JSON.parse(arena), models: JSON.parse(models) }) + "</script>",
    '<script type="importmap">' + inline({ imports }) + "</script>",
    "<!-- Three.js is bundled under the MIT License.\n" + license + "-->",
    '<script id="game-boot">',
  ].join("\n"));

await mkdir(output, { recursive: true });
await writeFile(new URL("Break Signal Practice.html", output), html);
await writeFile(new URL("Resonance.html", output), html);
console.log("Built dist/Resonance.html");
