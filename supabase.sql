-- Anonym räkning för Uppläsaren (valfritt). Kör i Supabase → SQL Editor.
-- Tabellen tar bara emot ett händelsenamn. Ingen text, inget användar-id och ingen IP sparas här.
create table if not exists public.upplasaren_events (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  event text not null check (event in ('open', 'play', 'voice_downloaded', 'mp3_saved', 'school_interest'))
);
alter table public.upplasaren_events enable row level security;
-- Besökare får bara lägga till rader, aldrig läsa, ändra eller ta bort.
create policy "anon insert only" on public.upplasaren_events for insert to anon with check (true);

-- Finns tabellen redan (skapad före händelsen 'mp3_saved')? Kör då detta en gång:
-- alter table public.upplasaren_events drop constraint if exists upplasaren_events_event_check;
-- alter table public.upplasaren_events add constraint upplasaren_events_event_check check (event in ('open', 'play', 'voice_downloaded', 'mp3_saved', 'school_interest'));

-- Exempel: händelser per dag
-- select date_trunc('day', created_at) as dag, event, count(*) from public.upplasaren_events group by 1, 2 order by 1 desc, 2;
