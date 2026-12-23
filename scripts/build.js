"use strict";

const fs = require("fs");
const path = require("path");

const rootDir = path.resolve(__dirname, "..");
const srcDir = path.join(rootDir, "src");
const distDir = path.join(rootDir, "dist");

function copyRecursive(src, dest) {
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      copyRecursive(path.join(src, entry), path.join(dest, entry));
    }
  } else {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
}

function build() {
  if (!fs.existsSync(srcDir)) {
    throw new Error("Source directory 'src' not found.");
  }

  fs.rmSync(distDir, { recursive: true, force: true });
  copyRecursive(srcDir, distDir);

  const requiredFiles = [
    "index.html",
    "styles.css",
    path.join("js", "config.js"),
    path.join("js", "todo-api.js"),
    path.join("js", "todo-migration.js"),
    path.join("js", "todo-store.js"),
    path.join("js", "app.js")
  ];

  for (const rel of requiredFiles) {
    const full = path.join(distDir, rel);
    if (!fs.existsSync(full)) {
      throw new Error(`Build verification failed: missing dist/${rel}`);
    }
  }

  console.log("Build succeeded -> dist/ ready with", requiredFiles.length, "verified files.");
}

build();
