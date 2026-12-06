-- Stable document rowids survive VACUUM. Only palette metadata from this
-- profile is searchable. Writes and their index changes commit together.
CREATE TABLE keyword_documents (
    rowid INTEGER PRIMARY KEY,
    kind TEXT NOT NULL,
    entry_id TEXT NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    UNIQUE (kind, entry_id)
);

CREATE VIRTUAL TABLE keyword_search_fts USING fts5(
    title, body, content='keyword_documents', content_rowid='rowid',
    tokenize='unicode61 remove_diacritics 2', prefix='2 3 4'
);

CREATE TRIGGER keyword_document_insert AFTER INSERT ON keyword_documents BEGIN
    INSERT INTO keyword_search_fts(rowid, title, body) VALUES (new.rowid, new.title, new.body);
END;
CREATE TRIGGER keyword_document_delete AFTER DELETE ON keyword_documents BEGIN
    INSERT INTO keyword_search_fts(keyword_search_fts, rowid, title, body)
    VALUES ('delete', old.rowid, old.title, old.body);
END;
CREATE TRIGGER keyword_document_update AFTER UPDATE OF title, body ON keyword_documents
WHEN old.title IS NOT new.title OR old.body IS NOT new.body BEGIN
    INSERT INTO keyword_search_fts(keyword_search_fts, rowid, title, body)
    VALUES ('delete', old.rowid, old.title, old.body);
    INSERT INTO keyword_search_fts(rowid, title, body) VALUES (new.rowid, new.title, new.body);
END;

INSERT INTO keyword_documents(kind, entry_id, title, body)
SELECT 'skill', id, name, coalesce(description, '') || ' ' || coalesce(synonyms, '') FROM skills;

CREATE TRIGGER keyword_skill_insert AFTER INSERT ON skills BEGIN
    INSERT INTO keyword_documents(kind, entry_id, title, body)
    VALUES ('skill', new.id, new.name, coalesce(new.description, '') || ' ' || coalesce(new.synonyms, ''))
    ON CONFLICT(kind, entry_id) DO UPDATE SET title = excluded.title, body = excluded.body;
END;
CREATE TRIGGER keyword_skill_update AFTER UPDATE OF id, name, description, synonyms ON skills BEGIN
    DELETE FROM keyword_documents WHERE old.id <> new.id AND kind = 'skill' AND entry_id = old.id;
    INSERT INTO keyword_documents(kind, entry_id, title, body)
    VALUES ('skill', new.id, new.name, coalesce(new.description, '') || ' ' || coalesce(new.synonyms, ''))
    ON CONFLICT(kind, entry_id) DO UPDATE SET title = excluded.title, body = excluded.body;
END;
CREATE TRIGGER keyword_skill_delete AFTER DELETE ON skills BEGIN
    DELETE FROM keyword_documents WHERE kind = 'skill' AND entry_id = old.id;
END;

INSERT INTO keyword_documents(kind, entry_id, title, body)
SELECT 'course', id, title, coalesce(description, '') || ' ' || coalesce(author_name, '') || ' ' || coalesce(tags, '') FROM courses;

CREATE TRIGGER keyword_course_insert AFTER INSERT ON courses BEGIN
    INSERT INTO keyword_documents(kind, entry_id, title, body)
    VALUES ('course', new.id, new.title, coalesce(new.description, '') || ' ' || coalesce(new.author_name, '') || ' ' || coalesce(new.tags, ''))
    ON CONFLICT(kind, entry_id) DO UPDATE SET title = excluded.title, body = excluded.body;
END;
CREATE TRIGGER keyword_course_update AFTER UPDATE OF id, title, description, author_name, tags ON courses BEGIN
    DELETE FROM keyword_documents WHERE old.id <> new.id AND kind = 'course' AND entry_id = old.id;
    INSERT INTO keyword_documents(kind, entry_id, title, body)
    VALUES ('course', new.id, new.title, coalesce(new.description, '') || ' ' || coalesce(new.author_name, '') || ' ' || coalesce(new.tags, ''))
    ON CONFLICT(kind, entry_id) DO UPDATE SET title = excluded.title, body = excluded.body;
END;
CREATE TRIGGER keyword_course_delete AFTER DELETE ON courses BEGIN
    DELETE FROM keyword_documents WHERE kind = 'course' AND entry_id = old.id;
END;

INSERT INTO keyword_documents(kind, entry_id, title, body)
SELECT 'catalog', course_id, title, coalesce(description, '') || ' ' || coalesce(tags, '') FROM catalog;

CREATE TRIGGER keyword_catalog_insert AFTER INSERT ON catalog BEGIN
    INSERT INTO keyword_documents(kind, entry_id, title, body)
    VALUES ('catalog', new.course_id, new.title, coalesce(new.description, '') || ' ' || coalesce(new.tags, ''))
    ON CONFLICT(kind, entry_id) DO UPDATE SET title = excluded.title, body = excluded.body;
END;
CREATE TRIGGER keyword_catalog_update AFTER UPDATE OF course_id, title, description, tags ON catalog BEGIN
    DELETE FROM keyword_documents WHERE old.course_id <> new.course_id AND kind = 'catalog' AND entry_id = old.course_id;
    INSERT INTO keyword_documents(kind, entry_id, title, body)
    VALUES ('catalog', new.course_id, new.title, coalesce(new.description, '') || ' ' || coalesce(new.tags, ''))
    ON CONFLICT(kind, entry_id) DO UPDATE SET title = excluded.title, body = excluded.body;
END;
CREATE TRIGGER keyword_catalog_delete AFTER DELETE ON catalog BEGIN
    DELETE FROM keyword_documents WHERE kind = 'catalog' AND entry_id = old.course_id;
END;

INSERT INTO keyword_documents(kind, entry_id, title, body)
SELECT 'classroom', id, name, coalesce(description, '') FROM classrooms;

CREATE TRIGGER keyword_classroom_insert AFTER INSERT ON classrooms BEGIN
    INSERT INTO keyword_documents(kind, entry_id, title, body)
    VALUES ('classroom', new.id, new.name, coalesce(new.description, ''))
    ON CONFLICT(kind, entry_id) DO UPDATE SET title = excluded.title, body = excluded.body;
END;
CREATE TRIGGER keyword_classroom_update AFTER UPDATE OF id, name, description ON classrooms BEGIN
    DELETE FROM keyword_documents WHERE old.id <> new.id AND kind = 'classroom' AND entry_id = old.id;
    INSERT INTO keyword_documents(kind, entry_id, title, body)
    VALUES ('classroom', new.id, new.name, coalesce(new.description, ''))
    ON CONFLICT(kind, entry_id) DO UPDATE SET title = excluded.title, body = excluded.body;
END;
CREATE TRIGGER keyword_classroom_delete AFTER DELETE ON classrooms BEGIN
    DELETE FROM keyword_documents WHERE kind = 'classroom' AND entry_id = old.id;
END;
