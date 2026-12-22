import js from "@eslint/js";
import globals from "globals";

export default [
  {ignores:["public/vendor/**","dist/**","backups/**","Roblox/**","Unity/**"]},
  js.configs.recommended,
  {files:["*.mjs","scripts/**/*.mjs","test/**/*.mjs"],languageOptions:{globals:globals.node}},
  {files:["public/**/*.mjs","scripts/smoke-browser.mjs","test/**/*.mjs"],languageOptions:{globals:globals.browser}}
];
