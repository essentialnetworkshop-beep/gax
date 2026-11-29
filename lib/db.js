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
    // Auto-sauvegarde périodique (défense en profondeur ; les mutations sont déjà persistées à chaud).
    this._autosave = setInterval(() => this.commit(), 15000);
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
  commit() {
    for (const name of Object.keys(this.tables)) {
      writeJSONAtomic(this._file(name), this.tables[name]);
    }
  }

  /** Persiste une seule table (légère, pour les mises à jour fréquentes type prix « live »). */
  commitOne(name) {
    if (this.tables[name]) writeJSONAtomic(this._file(name), this.tables[name]);
  }

  close() { if (this._autosave) clearInterval(this._autosave); }
}

module.exports = { DB };
