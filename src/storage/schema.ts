/**
 * Version of the index. Increase it when the tables change, but also when the parser
 * extracts different data: existing indexes are then rebuilt instead of migrated.
 */
export const indexVersion = 15;

export const schema = `
CREATE TABLE index_state (key TEXT PRIMARY KEY, value TEXT NOT NULL);

-- Every analyzed .typ file, including those that are not notes.
CREATE TABLE files (
  id INTEGER PRIMARY KEY,
  path TEXT NOT NULL UNIQUE,
  mtime INTEGER NOT NULL, size INTEGER NOT NULL, hash TEXT NOT NULL
);

-- \`id\` is not unique: duplicates must be kept in order to be reported.
CREATE TABLE notes (
  file INTEGER PRIMARY KEY REFERENCES files(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  schema_version INTEGER,
  title TEXT, type TEXT, status TEXT, created TEXT, modified TEXT,
  authors TEXT NOT NULL,          -- JSON
  description TEXT, extra TEXT NOT NULL, word_count INTEGER NOT NULL,
  id_start INTEGER NOT NULL, id_end INTEGER NOT NULL,
  projects_start INTEGER, projects_end INTEGER
);
CREATE INDEX notes_id ON notes(id);

CREATE TABLE sections (
  file INTEGER NOT NULL REFERENCES notes(file) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  anchor TEXT, title TEXT NOT NULL, level INTEGER NOT NULL,
  "start" INTEGER NOT NULL, "end" INTEGER NOT NULL,
  PRIMARY KEY (file, position)
);
CREATE TABLE fragments (
  file INTEGER NOT NULL REFERENCES notes(file) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  anchor TEXT NOT NULL, uid TEXT, uid_start INTEGER, uid_end INTEGER,
  "start" INTEGER NOT NULL, "end" INTEGER NOT NULL,
  PRIMARY KEY (file, position)
);
CREATE INDEX fragments_uid ON fragments(uid);

-- \`key\` is the lowercase form, used for comparison.
CREATE TABLE note_tags (
  file INTEGER NOT NULL REFERENCES notes(file) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  key TEXT NOT NULL, name TEXT NOT NULL,
  PRIMARY KEY (file, position)
);
CREATE INDEX note_tags_key ON note_tags(key);
CREATE TABLE aliases (
  file INTEGER NOT NULL REFERENCES notes(file) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  name TEXT NOT NULL,
  PRIMARY KEY (file, position)
);
CREATE TABLE project_notes (
  file INTEGER NOT NULL REFERENCES notes(file) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  project TEXT NOT NULL,
  PRIMARY KEY (file, position)
);
CREATE INDEX project_notes_project ON project_notes(project);

-- Semantic relations, kept separate from links.
CREATE TABLE relations (
  file INTEGER NOT NULL REFERENCES notes(file) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  type TEXT NOT NULL,
  target TEXT NOT NULL,           -- UUID
  "start" INTEGER NOT NULL, "end" INTEGER NOT NULL,
  PRIMARY KEY (file, position)
);
CREATE INDEX relations_target ON relations(target);

-- Targets are stored as written, whether they exist or not.
CREATE TABLE links (
  file INTEGER NOT NULL REFERENCES notes(file) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  kind TEXT NOT NULL,             -- link, ref, transclude, embed, resource, citation
  target TEXT NOT NULL,           -- UUID, path or key
  anchor TEXT,
  supplement TEXT,                -- place cited in a reference
  "start" INTEGER NOT NULL, "end" INTEGER NOT NULL,
  target_start INTEGER NOT NULL, target_end INTEGER NOT NULL,
  PRIMARY KEY (file, position)
);
CREATE INDEX links_target ON links(target);

CREATE TABLE tasks (
  file INTEGER NOT NULL REFERENCES notes(file) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  text TEXT NOT NULL, done INTEGER NOT NULL,
  due TEXT, priority TEXT, completed TEXT,
  "start" INTEGER NOT NULL, "end" INTEGER NOT NULL,
  PRIMARY KEY (file, position)
);

-- Calls to \`note-list\`. Their notes are computed for the manifest, and are not links.
CREATE TABLE lists (
  file INTEGER NOT NULL REFERENCES notes(file) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  query TEXT NOT NULL,            -- JSON
  PRIMARY KEY (file, position)
);

-- Diagnostics determined from the file alone.
CREATE TABLE diagnostics (
  file INTEGER NOT NULL REFERENCES files(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  code TEXT NOT NULL, severity TEXT NOT NULL, message TEXT NOT NULL,
  "start" INTEGER NOT NULL, "end" INTEGER NOT NULL,
  PRIMARY KEY (file, position)
);

-- Several entries can have the same key: the first one is used, the others are reported.
CREATE TABLE citations (
  position INTEGER PRIMARY KEY,
  key TEXT NOT NULL,
  type TEXT NOT NULL, title TEXT,
  authors TEXT NOT NULL,          -- JSON: family names
  year TEXT,
  path TEXT NOT NULL,
  "start" INTEGER NOT NULL, "end" INTEGER NOT NULL
);
CREATE INDEX citations_key ON citations(key, position);

CREATE VIRTUAL TABLE note_fts USING fts5(
  title, aliases, tags, description, body,
  tokenize = "unicode61 remove_diacritics 2"
);                                -- rowid = file
`;
