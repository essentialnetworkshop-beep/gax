"use strict";
// GAX — utilitaires génériques
const crypto = require("crypto");
const fs = require("fs");

const uid = (len = 16) => crypto.randomBytes(len).toString("hex");
const now = () => new Date().toISOString();

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Écriture atomique simple : écrit dans un fichier temporaire puis renomme.
function writeJSONAtomic(path, data) {
  const tmp = path + ".tmp-" + uid(6);
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, path);
}

function readJSON(path, fallback) {
  try {
    return JSON.parse(fs.readFileSync(path, "utf8"));
  } catch {
    return fallback;
  }
}

const clamp = (n, min, max) => Math.max(min, Math.min(max, n));

function deepClone(o) {
  return o === undefined ? undefined : JSON.parse(JSON.stringify(o));
}

// Nettoyage basique d'entrée (pas de substitut à une validation par champ).
function cleanString(s, maxLen = 200) {
  if (typeof s !== "string") return null;
  const t = s.trim().replace(/\s+/g, " ").slice(0, maxLen);
  return t.length ? t : null;
}

module.exports = { uid, now, sleep, writeJSONAtomic, readJSON, clamp, deepClone, cleanString };
