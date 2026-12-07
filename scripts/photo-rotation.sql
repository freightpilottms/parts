ALTER TABLE parts_app.photos ADD COLUMN IF NOT EXISTS rotation integer NOT NULL DEFAULT 0 CHECK(rotation IN (0,90,180,270));
