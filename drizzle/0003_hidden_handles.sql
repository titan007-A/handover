-- A hidden handle must not be findable: index it only when the seller shows it.
create or replace function listings_search_refresh() returns trigger language plpgsql as $$
declare
  handle_text text := case when new.show_handle
    then new.handle::text || ' ' || regexp_replace(new.handle::text, '[._]+', ' ', 'g')
    else '' end;
begin
  new.search :=
    setweight(to_tsvector('simple', unaccent(coalesce(new.title, '') || ' ' || handle_text)), 'A') ||
    setweight(to_tsvector('simple', unaccent(new.niche || ' ' || array_to_string(new.tags, ' '))), 'B') ||
    setweight(to_tsvector('simple', unaccent(coalesce(new.description, ''))), 'C');
  return new;
end $$;
--> statement-breakpoint
drop trigger listings_search_trg on listings;
--> statement-breakpoint
create trigger listings_search_trg
  before insert or update of title, handle, show_handle, niche, tags, description on listings
  for each row execute function listings_search_refresh();
--> statement-breakpoint
update listings set title = title;
--> statement-breakpoint
select refresh_search_words();
