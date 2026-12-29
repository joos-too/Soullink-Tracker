begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select no_plan();
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);

create temporary table custom_fixture as
select private.canonical_tracker_state_v3('{
  "levelCaps":[
    {"id":1,"arena":"Custom first","level":"8"},
    {"id":2,"arena":"Custom middle","level":"20"},
    {"id":3,"arena":"Custom final","level":"30"}
  ],
  "rivalCaps":[{"id":1,"rival":"Custom rival","location":"Custom route","level":"10"}]
}', 1, 10) as state;

select throws_ok(
  $$select public.create_tracker('Missing arena', array['Red'], 'custom', true, null,
    jsonb_set(state, '{levelCaps}', '[]')) from custom_fixture$$,
  '23514', 'invalid_custom_tracker_caps', 'custom tracker needs an arena'
);
select throws_ok(
  $$select public.create_tracker('Restricted', array['Red'], 'custom', false, null, state) from custom_fixture$$,
  '23514', null, 'custom tracker requires the version override'
);

create temporary table custom_tracker as
select public.create_tracker('Custom', array['Red'], 'custom', true, null, state) as id
from custom_fixture;

select is(summary ->> 'progressPct', '0', 'new custom tracker starts with zero progress')
from public.tracker_states where tracker_id = (select id from custom_tracker);

select lives_ok(
  $$select public.update_tracker_state(tracker_id, revision,
    jsonb_set(jsonb_set(state, '{levelCaps,0,done}', 'true'), '{rivalCaps,0,revealed}', 'true'))
    from public.tracker_states where tracker_id = (select id from custom_tracker)$$,
  'progress-only changes are allowed by the actual state RPC'
);
select is(summary ->> 'progressPct', '33', 'rival caps do not contribute to custom progress')
from public.tracker_states where tracker_id = (select id from custom_tracker);

select throws_ok(
  $$select public.update_tracker_state(tracker_id, revision, jsonb_set(state, '{levelCaps,0,arena}', '"Official arena"'))
    from public.tracker_states where tracker_id = (select id from custom_tracker)$$,
  '23514', 'custom_tracker_caps_are_fixed', 'old clients cannot replace custom definitions'
);
select throws_ok(
  $$update public.trackers set game_version_id = 'gen5_bw' where id = (select id from custom_tracker)$$,
  '23514', 'custom_tracker_game_is_fixed', 'metadata cannot bypass the custom state guard'
);
select lives_ok(
  $$select public.update_tracker_state(tracker_id, revision,
    jsonb_set(jsonb_set(state, '{levelCaps,1,done}', 'true'), '{levelCaps,2,done}', 'true'))
    from public.tracker_states where tracker_id = (select id from custom_tracker)$$,
  'the arena run can be completed while the rival cap is still open'
);
select is(summary -> 'championDone', 'true'::jsonb, 'three arena caps can complete a custom run')
from public.tracker_states where tracker_id = (select id from custom_tracker);
select is(summary ->> 'progressPct', '100', 'completed custom run is at 100 percent')
from public.tracker_states where tracker_id = (select id from custom_tracker);
select lives_ok('set constraints all immediate', 'custom tracker satisfies deferred constraints');

select * from finish();
rollback;
