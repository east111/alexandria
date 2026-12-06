-- The row belongs to one encrypted profile. Replacing an entry removes
-- its vector immediately, even while its next embedding is being computed.
CREATE TABLE meaning_vectors (
    document_id INTEGER PRIMARY KEY REFERENCES keyword_documents(rowid) ON DELETE CASCADE,
    input_hash BLOB NOT NULL CHECK(length(input_hash) = 32),
    revision TEXT NOT NULL,
    vector BLOB NOT NULL CHECK(length(vector) = 1536)
);
CREATE TRIGGER invalidate_meaning_vector AFTER UPDATE OF title, body ON keyword_documents
WHEN old.title IS NOT new.title OR old.body IS NOT new.body BEGIN
    DELETE FROM meaning_vectors WHERE document_id = new.rowid;
END;
-- Skills use exactly the title and description used to build the shipped
-- vectors. Classroom visibility follows the keyword query on every read.
CREATE VIEW meaning_documents AS
SELECT d.rowid AS document_id, d.kind, d.entry_id, d.title,
    d.title || CASE WHEN trim(coalesce(s.description, c.description, a.description, r.description, '')) = ''
        THEN '' ELSE '. ' || trim(coalesce(s.description, c.description, a.description, r.description)) END AS passage
FROM keyword_documents d
LEFT JOIN skills s ON d.kind = 'skill' AND s.id = d.entry_id
LEFT JOIN courses c ON d.kind = 'course' AND c.id = d.entry_id
LEFT JOIN catalog a ON d.kind = 'catalog' AND a.course_id = d.entry_id
LEFT JOIN classrooms r ON d.kind = 'classroom' AND r.id = d.entry_id
WHERE d.kind <> 'classroom' OR (r.status = 'active' AND EXISTS (
    SELECT 1 FROM classroom_members m JOIN local_identity i ON i.id = 1 AND i.stake_address = m.stake_address
    WHERE m.classroom_id = r.id
));
