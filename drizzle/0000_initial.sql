CREATE TABLE members(id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, salt TEXT NOT NULL, secret TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('adopter','staff','manager')));
--> statement-breakpoint
CREATE UNIQUE INDEX one_manager ON members(role) WHERE role='manager';
--> statement-breakpoint
CREATE TABLE sessions(token TEXT PRIMARY KEY, member TEXT REFERENCES members(id), expires INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE limits_ph(bucket TEXT PRIMARY KEY, hits INTEGER NOT NULL, expires INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE animals(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, species TEXT NOT NULL, breed TEXT NOT NULL, months INTEGER NOT NULL, sex TEXT NOT NULL, area TEXT NOT NULL, story TEXT NOT NULL, photo TEXT NOT NULL, hidden INTEGER DEFAULT 0);
--> statement-breakpoint
CREATE TABLE requests(id INTEGER PRIMARY KEY AUTOINCREMENT, pet INTEGER NOT NULL REFERENCES animals(id), applicant TEXT NOT NULL REFERENCES members(id), phone TEXT NOT NULL, home TEXT NOT NULL, reason TEXT NOT NULL, status TEXT NOT NULL, note TEXT DEFAULT '', created TEXT NOT NULL, updated TEXT NOT NULL);
--> statement-breakpoint
CREATE UNIQUE INDEX one_match ON requests(pet) WHERE status IN ('Approved','Adopted');
--> statement-breakpoint
CREATE UNIQUE INDEX active_request ON requests(pet,applicant) WHERE status IN ('Pending','Approved','Adopted');
--> statement-breakpoint
CREATE TABLE saved(member TEXT REFERENCES members(id), pet INTEGER REFERENCES animals(id), PRIMARY KEY(member,pet));
