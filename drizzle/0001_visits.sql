ALTER TABLE requests ADD COLUMN visit TEXT;
--> statement-breakpoint
CREATE UNIQUE INDEX one_visit_per_slot ON requests(visit) WHERE status='Approved';
