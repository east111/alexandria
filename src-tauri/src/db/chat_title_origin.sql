ALTER TABLE chat_threads ADD COLUMN title_origin TEXT NOT NULL DEFAULT 'placeholder'
    CHECK (title_origin IN ('placeholder', 'automatic', 'typed'));

-- Earlier threads did not record who named them. Preserve every existing name.
UPDATE chat_threads SET title_origin = 'typed' WHERE title <> '';
