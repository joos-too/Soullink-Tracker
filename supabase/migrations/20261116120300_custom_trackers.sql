alter table public.trackers
  add constraint custom_trackers_require_version_override
  check (game_version_id <> 'custom' or all_pokemon_and_items);

-- Custom cap definitions are set at creation. Prevent metadata edits that could
-- bypass the state trigger or reinterpret official caps as custom definitions.
create function private.keep_custom_tracker_game()
returns trigger language plpgsql set search_path = pg_catalog as $$
begin
  if new.game_version_id is distinct from old.game_version_id
    and 'custom' in (old.game_version_id, new.game_version_id)
  then
    raise exception using errcode = '23514', message = 'custom_tracker_game_is_fixed';
  end if;
  return new;
end;
$$;

create trigger keep_custom_tracker_game
before update of game_version_id on public.trackers
for each row execute function private.keep_custom_tracker_game();

-- The standard summary also supplies the arena count and non-progress fields.
create function private.compute_tracker_summary(p_state jsonb, p_game_version_id text)
returns jsonb language plpgsql immutable set search_path = pg_catalog as $$
declare
  summary jsonb := private.compute_tracker_summary(p_state);
  arena_count integer;
  done_count integer;
begin
  if p_game_version_id is distinct from 'custom' then return summary; end if;
  arena_count := jsonb_array_length(p_state -> 'levelCaps');
  done_count := (summary ->> 'doneCapsCount')::integer;
  return summary || jsonb_build_object(
    'championDone', arena_count > 0 and done_count = arena_count,
    'progressPct', case
      when arena_count = 0 then 0
      when done_count = arena_count then 100
      else least(99, round(100.0 * done_count / arena_count))
    end
  );
end;
$$;

-- Only strip progress fields. Comparing JSON arrays also checks IDs and order.
create function private.custom_cap_definitions(caps jsonb, progress_fields text[])
returns jsonb language sql immutable set search_path = pg_catalog as $$
  select coalesce(jsonb_agg(entry - progress_fields order by position), '[]'::jsonb)
  from jsonb_array_elements(caps) with ordinality as cap(entry, position);
$$;

create or replace function private.set_tracker_state_derived_fields()
returns trigger language plpgsql security definer set search_path = pg_catalog as $$
declare
  version_id text;
begin
  select game_version_id into version_id from public.trackers where id = new.tracker_id;
  if version_id = 'custom' then
    if not private.tracker_state_v3_is_valid(new.state) then
      raise exception using errcode = '23514', message = 'invalid_custom_tracker_state';
    end if;

    if tg_op = 'INSERT' then
      if jsonb_array_length(new.state -> 'levelCaps') = 0
        or exists (
          select 1
          from jsonb_array_elements(new.state -> 'levelCaps') with ordinality as cap(entry, position)
          where entry -> 'id' <> to_jsonb(position)
            or entry ->> 'arena' !~ '[^[:space:]]'
            or entry ->> 'level' !~ '[^[:space:]]'
        ) or exists (
          select 1
          from jsonb_array_elements(new.state -> 'rivalCaps') with ordinality as cap(entry, position)
          where entry -> 'id' <> to_jsonb(position)
            or jsonb_typeof(entry -> 'rival') <> 'string'
            or entry ->> 'rival' !~ '[^[:space:]]'
            or entry ->> 'location' !~ '[^[:space:]]'
            or entry ->> 'level' !~ '[^[:space:]]'
        )
      then
        raise exception using errcode = '23514', message = 'invalid_custom_tracker_caps';
      end if;
    elsif private.custom_cap_definitions(new.state -> 'levelCaps', array['done'])
        is distinct from private.custom_cap_definitions(old.state -> 'levelCaps', array['done'])
      or private.custom_cap_definitions(new.state -> 'rivalCaps', array['done', 'revealed'])
        is distinct from private.custom_cap_definitions(old.state -> 'rivalCaps', array['done', 'revealed'])
    then
      raise exception using errcode = '23514', message = 'custom_tracker_caps_are_fixed';
    end if;
  end if;

  new.summary := private.compute_tracker_summary(new.state, version_id);
  return new;
end;
$$;
