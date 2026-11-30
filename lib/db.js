"use strict";
// GAX — Couche de persistance.
// Base de données JSON multi-fichiers, atomique (writeJSONAtomic), avec index mémoire.
// Un seul processus (node server) écrit ; chaque mutation passe par db.commit().
const fs = require("fs");
const path = require("path");
const { writeJSONAtomic, readJSON, deepClone, uid, now } = require("./util");

class DB {
  constructor(dataDir) {
    this.dataDir = dataDir;
    this.tables = {};
    fs.mkdirSync(dataDir, { recursive: true });
    this.loadAll();
    const url = process.env.GAX_SUPABASE_URL;
    const key = process.env.GAX_SUPABASE_SERVICE_ROLE_KEY;
    const required = process.env.GAX_PERSISTENCE_REQUIRED === "1";
    if (Boolean(url) !== Boolean(key)) {
      throw new Error("GAX_SUPABASE_URL et GAX_SUPABASE_SERVICE_ROLE_KEY doivent être configurées ensemble.");
    }
    if (required && !url) {
      throw new Error("La persistance Supabase est requise mais ses variables d'environnement sont absentes.");
    }
    this.remote = url ? { url: url.replace(/\/+$/, ""), key } : null;
    this.dirty = false;
    this.flushPromise = null;
    // Auto-sauvegarde périodique (défense en profondeur ; les mutations sont déjà persistées à chaud).
    this._autosave = setInterval(() => {
      this._writeTables();
      if (this.remote && this.dirty) {
        this.flush().catch((error) => console.error("GAX persistence failure:", error.message));
      }
    }, 15000);
    if (this._autosave.unref) this._autosave.unref();
  }

  _file(name) { return path.join(this.dataDir, name + ".json"); }

  loadAll() {
    for (const f of fs.readdirSync(this.dataDir)) {
      if (!f.endsWith(".json")) continue;
      const name = f.slice(0, -5);
      this.tables[name] = readJSON(this._file(name), {});
    }
    // Garantit les tables de base
    for (const t of ["users", "game_lib", "market_items", "events"]) {
      if (!this.tables[t]) this.tables[t] = {};
    }
  }

  async initialize() {
    if (!this.remote) return;
    const response = await fetch(this._remoteUrl("?id=eq.main&select=snapshot"), {
      headers: this._remoteHeaders(),
    });
    if (!response.ok) {
      throw new Error("Lecture de la base Supabase impossible (HTTP " + response.status + ").");
    }
    const rows = await response.json();
    if (!Array.isArray(rows) || !rows.length) return;
    const snapshot = rows[0].snapshot;
    if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) {
      throw new Error("La sauvegarde Supabase est invalide.");
    }
    if (!snapshot.tables || typeof snapshot.tables !== "object" || Array.isArray(snapshot.tables) ||
        !snapshot.proofFiles || typeof snapshot.proofFiles !== "object" || Array.isArray(snapshot.proofFiles)) {
      throw new Error("La sauvegarde Supabase ne contient pas les données attendues.");
    }
    for (const [name, value] of Object.entries(snapshot.tables)) {
      if (!/^[a-z0-9_-]+$/i.test(name) || !value || typeof value !== "object" || Array.isArray(value)) {
        throw new Error("La sauvegarde Supabase contient une table invalide.");
      }
    }
    this.tables = snapshot.tables;
    for (const [name, value] of Object.entries(this.tables)) {
      writeJSONAtomic(this._file(name), value);
    }
    const proofDir = path.join(this.dataDir, "proofs");
    fs.mkdirSync(proofDir, { recursive: true });
    for (const [name, contents] of Object.entries(snapshot.proofFiles)) {
      if (!/^[a-z0-9_-]+\.(png|jpe?g|gif|webp)$/i.test(name) || typeof contents !== "string") {
        throw new Error("La sauvegarde Supabase contient un fichier de preuve invalide.");
      }
      fs.writeFileSync(path.join(proofDir, name), Buffer.from(contents, "base64"));
    }
  }

  get tableNames() { return Object.keys(this.tables); }

  /** Retourne une copie profonde de la table (lecture sûre). */
  read(name) {
    return deepClone(this.tables[name] || {});
  }

  /** Accès direct à un enregistrement. */
  get(name, id) {
    const t = this.tables[name] || {};
    return t[id] ? deepClone(t[id]) : null;
  }

  /** Mutations : fn(tableRef) peut modifier ; commit persiste atomiquement. Retourne le résultat de fn. */
  update(name, fn, opts = {}) {
    const t = this.tables[name] || (this.tables[name] = {});
    const result = fn(t);
    this.commit();
    return result;
  }

  /** Raccourci insertion avec id + createdAt. */
  insert(name, record) {
    return this.update(name, (t) => {
      let id = record.id || uid();
      while (t[id]) id = uid(8);
      t[id] = { id, createdAt: now(), ...record, id };
      return t[id];
    });
  }

  /** Raccourci modification ; retourne l'enregistrement mis à jour ou null. */
  patch(name, id, changes) {
    return this.update(name, (t) => {
      if (!t[id]) return null;
      Object.assign(t[id], changes, { updatedAt: now() });
      return t[id];
    });
  }

  remove(name, id) {
    return this.update(name, (t) => {
      if (t[id]) { delete t[id]; return true; }
      return false;
    });
  }

  /** Persiste toutes les tables de façon atomique. */
  _writeTables() {
    for (const name of Object.keys(this.tables)) {
      writeJSONAtomic(this._file(name), this.tables[name]);
    }
  }

  commit() {
    this._writeTables();
    if (this.remote) this.dirty = true;
  }

  /** Persiste une seule table (légère, pour les mises à jour fréquentes type prix « live »). */
  commitOne(name) {
    if (this.tables[name]) {
      writeJSONAtomic(this._file(name), this.tables[name]);
      if (this.remote) this.dirty = true;
    }
  }

  _remoteUrl(query) {
    return this.remote.url + "/rest/v1/gax_state" + query;
  }

  _remoteHeaders() {
    return {
      apikey: this.remote.key,
      Authorization: "Bearer " + this.remote.key,
      "Content-Type": "application/json",
    };
  }

  _snapshot() {
    const proofFiles = {};
    const proofDir = path.join(this.dataDir, "proofs");
    if (fs.existsSync(proofDir)) {
      for (const name of fs.readdirSync(proofDir)) {
        const file = path.join(proofDir, name);
        if (/^[a-z0-9_-]+\.(png|jpe?g|gif|webp)$/i.test(name) && fs.statSync(file).isFile()) {
          proofFiles[name] = fs.readFileSync(file).toString("base64");
        }
      }
    }
    return { tables: this.tables, proofFiles };
  }

  async flush() {
    if (!this.remote) return;
    while (this.dirty || this.flushPromise) {
      if (this.flushPromise) {
        await this.flushPromise;
        continue;
      }
      this.dirty = false;
      const snapshot = this._snapshot();
      const t0 = Date.now();
      this.flushPromise = fetch(this._remoteUrl("?on_conflict=id"), {
        method: "POST",
        headers: { ...this._remoteHeaders(), Prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify({ id: "main", snapshot, updated_at: now() }),
      }).then((response) => {
        if (!response.ok) {
          throw new Error("Écriture dans la base Supabase impossible (HTTP " + response.status + ").");
        }
        this.persistStatus = { ok: true, at: Date.now(), ms: Date.now() - t0, error: null };
      }).catch((error) => {
        this.persistStatus = { ok: false, at: Date.now(), ms: Date.now() - t0, error: String(error && error.message || error) };
        this.dirty = true;
        throw error;
      }).finally(() => {
        this.flushPromise = null;
      });
      await this.flushPromise;
    }
  }

  close() { if (this._autosave) clearInterval(this._autosave); }
}

module.exports = { DB };
