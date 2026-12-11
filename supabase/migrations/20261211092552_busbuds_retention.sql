-- Supabase supports pg_cron. Vanilla PostgreSQL can run the same maintenance
-- separately and does not need the extension to run the application.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('busbuds-daily-session-cleanup', '10 3 * * *', $job$
      delete from busbuds_private.rate_limits where bucket < now() - interval '1 day';
      delete from busbuds_private.sessions where expires_at <= now();
    $job$);
  end if;
end $$;
