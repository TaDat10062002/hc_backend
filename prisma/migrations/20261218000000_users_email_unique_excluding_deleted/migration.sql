-- Email only has to be unique among users that are not DELETED.
DROP INDEX "users_email_unique";

CREATE UNIQUE INDEX "users_email_unique" ON "users"("email") WHERE (status <> 'DELETED'::user_status);
