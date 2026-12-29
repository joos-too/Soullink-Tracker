-- Validate custom definitions on every write. IDs are stable across edits and
-- need only be unique within their own list.
create or replace function private.set_tracker_state_derived_fields()
returns trigger language plpgsql security definer set search_path = pg_catalog as $$
declare
  version_id text;
  cap_key text;
begin
  select game_version_id into version_id from public.trackers where id = new.tracker_id;
  if version_id = 'custom' then
    if not private.tracker_state_v3_is_valid(new.state) then
      raise exception using errcode = '23514', message = 'invalid_custom_tracker_state';
    end if;

    foreach cap_key in array array['levelCaps', 'rivalCaps'] loop
      if (cap_key = 'levelCaps' and jsonb_array_length(new.state -> cap_key) = 0)
        or exists (
          select 1 from jsonb_array_elements(new.state -> cap_key) as cap(entry)
          where (entry ->> 'id')::numeric not between 1 and 2147483647
            or trunc((entry ->> 'id')::numeric) <> (entry ->> 'id')::numeric
            or entry ->> 'level' !~ '[^[:space:]]'
            or case when cap_key = 'levelCaps' then entry ->> 'arena' !~ '[^[:space:]]'
                    else jsonb_typeof(entry -> 'rival') <> 'string'
                      or entry ->> 'rival' !~ '[^[:space:]]'
                      or entry ->> 'location' !~ '[^[:space:]]'
               end
        ) or exists (
          select 1 from jsonb_array_elements(new.state -> cap_key) as cap(entry)
          group by (entry ->> 'id')::numeric having count(*) > 1
        )
      then
        raise exception using errcode = '23514', message = 'invalid_custom_tracker_caps';
      end if;
    end loop;
  end if;

  new.summary := private.compute_tracker_summary(new.state, version_id);
  return new;
end;
$$;

-- Only the explicit cap editor can change definitions. Both write paths use
-- the same access check and locked revision before comparing or saving state.
create function private.write_tracker_state(
  p_tracker_id uuid,
  p_expected_revision bigint,
  p_state jsonb,
  p_edit_custom_caps boolean
)
returns public.tracker_states language plpgsql set search_path = pg_catalog as $$
declare
  previous_state jsonb;
  version_id text;
  updated_state public.tracker_states;
begin
  if not private.is_tracker_writer(p_tracker_id, auth.uid()) then
    raise exception using errcode = '42501', message = 'tracker_write_access_required';
  end if;
  if p_state is null or jsonb_typeof(p_state) <> 'object'
    or p_state ?| array['playerNames', 'rulesetId']
    or not private.tracker_state_v3_is_valid(p_state)
  then
    raise exception using errcode = '22023', message = 'invalid_tracker_state';
  end if;

  select s.state, t.game_version_id into previous_state, version_id
  from public.tracker_states s join public.trackers t on t.id = s.tracker_id
  where s.tracker_id = p_tracker_id and s.revision = p_expected_revision
  for update of s;
  if not found then
    raise sqlstate 'PT409' using message = 'state_revision_conflict';
  end if;

  if p_edit_custom_caps then
    if version_id <> 'custom'
      or (p_state - array['levelCaps', 'rivalCaps']) is distinct from
        (previous_state - array['levelCaps', 'rivalCaps'])
    then
      raise exception using errcode = '22023', message = 'invalid_custom_cap_edit';
    end if;
  elsif version_id = 'custom' and (
    private.custom_cap_definitions(p_state -> 'levelCaps', array['done'])
      is distinct from private.custom_cap_definitions(previous_state -> 'levelCaps', array['done'])
    or private.custom_cap_definitions(p_state -> 'rivalCaps', array['done', 'revealed'])
      is distinct from private.custom_cap_definitions(previous_state -> 'rivalCaps', array['done', 'revealed'])
  ) then
    raise exception using errcode = '23514', message = 'custom_tracker_caps_are_fixed';
  end if;

  update public.tracker_states
  set state = p_state,
      schema_version = 3,
      revision = revision + 1,
      updated_at = now(),
      updated_by = auth.uid()
  where tracker_id = p_tracker_id
  returning * into updated_state;
  return updated_state;
end;
$$;

revoke all on function private.write_tracker_state(uuid, bigint, jsonb, boolean) from public;

create or replace function public.update_tracker_state(
  p_tracker_id uuid,
  p_expected_revision bigint,
  p_state jsonb
)
returns public.tracker_states language sql security definer set search_path = pg_catalog as $$
  select private.write_tracker_state(p_tracker_id, p_expected_revision, p_state, false);
$$;

create function public.update_tracker_state_with_custom_caps(
  p_tracker_id uuid,
  p_expected_revision bigint,
  p_state jsonb
)
returns public.tracker_states language sql security definer set search_path = pg_catalog as $$
  select private.write_tracker_state(p_tracker_id, p_expected_revision, p_state, true);
$$;

revoke all on function public.update_tracker_state_with_custom_caps(uuid, bigint, jsonb) from public;
grant execute on function public.update_tracker_state_with_custom_caps(uuid, bigint, jsonb) to authenticated;
