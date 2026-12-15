-- Search document for a listing. 'simple' keeps handles and non-English words intact;
-- queries use prefix matching instead of stemming.
create or replace function listings_search_refresh() returns trigger language plpgsql as $$
begin
  new.search :=
    setweight(to_tsvector('simple', unaccent(
      coalesce(new.title, '') || ' ' || new.handle::text || ' ' || regexp_replace(new.handle::text, '[._]+', ' ', 'g')
    )), 'A') ||
    setweight(to_tsvector('simple', unaccent(new.niche || ' ' || array_to_string(new.tags, ' '))), 'B') ||
    setweight(to_tsvector('simple', unaccent(coalesce(new.description, ''))), 'C');
  return new;
end $$;
--> statement-breakpoint
create trigger listings_search_trg
  before insert or update of title, handle, niche, tags, description on listings
  for each row execute function listings_search_refresh();
--> statement-breakpoint
-- Words that appear in live listings, for "did you mean" corrections.
-- Filled by refresh_search_words() whenever a listing goes live or leaves the market.
create table search_words (word text primary key, ndoc integer not null);
--> statement-breakpoint
create index search_words_trgm_idx on search_words using gin (word gin_trgm_ops);
--> statement-breakpoint
create or replace function refresh_search_words() returns void language plpgsql as $$
begin
  delete from search_words;
  insert into search_words (word, ndoc)
    select word, ndoc from ts_stat('select search from listings where status = ''live''')
    where length(word) > 2;
end $$;
