CREATE TABLE IF NOT EXISTS travel_requests (
 id TEXT PRIMARY KEY,
 created_at TEXT NOT NULL,
 name TEXT NOT NULL,
 email TEXT NOT NULL,
 phone TEXT,
 trip_type TEXT NOT NULL,
 destination TEXT,
 departure TEXT,
 return_date TEXT,
 travelers INTEGER NOT NULL CHECK(travelers BETWEEN 1 AND 100),
 budget TEXT NOT NULL,
 details TEXT,
 consent INTEGER NOT NULL CHECK(consent = 1),
 email_status TEXT NOT NULL DEFAULT 'not_configured' CHECK(email_status IN ('not_configured','accepted','failed')),
 email_sent_at TEXT,
 status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new','contacted','closed'))
);
CREATE INDEX IF NOT EXISTS travel_requests_created_at ON travel_requests(created_at DESC);
CREATE TABLE IF NOT EXISTS newsletter_subscribers (
 email TEXT PRIMARY KEY,
 first_name TEXT,
 created_at TEXT NOT NULL,
 source TEXT NOT NULL,
 consent_text TEXT NOT NULL,
 resend_status TEXT NOT NULL DEFAULT 'pending' CHECK(resend_status IN ('pending','added','failed'))
);
