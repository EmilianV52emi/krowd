-- Scheduled jobs. Kept separate so the core schema doesn't depend on pg_cron.
create extension if not exists pg_cron with schema pg_catalog;

-- 2h-before reminders for going/maybe guests
select cron.schedule('event-reminders', '*/10 * * * *', $$ select public.send_event_reminders(); $$);

-- Outings are ephemeral: hard-delete a day after they expire
select cron.schedule('purge-expired-outings', '15 * * * *', $$ select public.purge_expired_outings(); $$);
