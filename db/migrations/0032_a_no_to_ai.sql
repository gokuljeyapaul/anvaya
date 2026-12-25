-- Whether its author allowed AI when they said it. A yes that comes later doesn't count for what was said with a no.
alter table turn add column with_ai boolean not null default false;
update turn set with_ai = true
 where exists (select 1 from job where job.turn_id = turn.id) or exists (select 1 from derived where derived.turn_id = turn.id);

-- A word somebody keeps has its own words, meaning and times, so it stays when what AI made of the story goes. A story
-- that is written down again may have another word in the same place.
alter table kept_word
  add column text text check (text <> ''),
  add column meaning text,
  add column start_ms integer check (start_ms >= 0),
  add column end_ms integer check (end_ms >= start_ms);
update kept_word set
  text = said.word ->> 'text', start_ms = (said.word ->> 'startMs')::int, end_ms = (said.word ->> 'endMs')::int
  from (select turn_id, content -> 'words' as words from derived where kind = 'transcript') as told,
       lateral (select told.words -> kept_word.word as word) as said
 where told.turn_id = kept_word.turn_id;
update kept_word set meaning = found.meaning
  from (select turn_id, (suggested ->> 'word')::int as word, suggested ->> 'meaning' as meaning
          from derived, jsonb_array_elements(content -> 'wordsWorthKeeping') as suggested where kind = 'suggestions') as found
 where found.turn_id = kept_word.turn_id and found.word = kept_word.word;
-- Nobody could see these: their story was never written down.
delete from kept_word where text is null;
alter table kept_word
  alter column text set not null, alter column start_ms set not null, alter column end_ms set not null,
  drop constraint kept_word_turn_id_word_key,
  add unique (turn_id, word, text);
