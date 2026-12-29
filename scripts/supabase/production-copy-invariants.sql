DO $$ BEGIN
  IF EXISTS (SELECT id FROM auth.users EXCEPT SELECT id FROM public.profiles)
     OR EXISTS (SELECT id FROM public.profiles EXCEPT SELECT id FROM auth.users) THEN
    RAISE EXCEPTION 'Auth/profile relationship mismatch';
  END IF;
  IF EXISTS (SELECT 1 FROM public.profiles WHERE (allow_image_loading IS NULL) <> (image_consent_updated_at IS NULL)) THEN
    RAISE EXCEPTION 'Invalid profile consent timestamp';
  END IF;
  IF EXISTS (
    SELECT 1 FROM auth.identities i LEFT JOIN auth.users u ON u.id = i.user_id
    WHERE u.id IS NULL OR i.provider <> 'email'
  ) OR EXISTS (
    SELECT 1 FROM auth.users u WHERE NOT EXISTS (SELECT 1 FROM auth.identities i WHERE i.user_id = u.id)
  ) THEN
    RAISE EXCEPTION 'Missing or unsupported Auth identity';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.trackers t LEFT JOIN public.tracker_states s ON s.tracker_id = t.id
    WHERE s.tracker_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.tracker_members m
      WHERE m.tracker_id = t.id AND m.user_id = t.created_by AND m.role = 'owner'
    )
  ) THEN
    RAISE EXCEPTION 'Missing tracker state or owner';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.trackers t LEFT JOIN public.profiles p ON p.id = t.created_by WHERE p.id IS NULL
  ) OR EXISTS (
    SELECT 1 FROM public.tracker_members m LEFT JOIN public.trackers t ON t.id = m.tracker_id
    LEFT JOIN public.profiles p ON p.id = m.user_id WHERE t.id IS NULL OR p.id IS NULL
  ) OR EXISTS (
    SELECT 1 FROM public.tracker_states s LEFT JOIN public.trackers t ON t.id = s.tracker_id
    LEFT JOIN public.profiles p ON p.id = s.updated_by WHERE t.id IS NULL OR (s.updated_by IS NOT NULL AND p.id IS NULL)
  ) OR EXISTS (
    SELECT 1 FROM public.rulesets r LEFT JOIN public.profiles p ON p.id = r.owner_id WHERE p.id IS NULL
  ) OR EXISTS (
    SELECT 1 FROM public.tracker_members m JOIN public.trackers t ON t.id = m.tracker_id
    WHERE m.role = 'owner' AND m.user_id <> t.created_by
  ) THEN
    RAISE EXCEPTION 'Orphaned tracker data or inconsistent ownership';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.tracker_states s JOIN public.trackers t ON t.id = s.tracker_id
    WHERE s.summary IS DISTINCT FROM private.compute_tracker_summary(s.state, t.game_version_id)
       OR NOT private.tracker_state_v3_is_valid(s.state)
       OR s.schema_version <> 3
       OR EXISTS (
         SELECT 1 FROM unnest(ARRAY['fossils', 'items']) AS field(key)
         WHERE jsonb_array_length(s.state -> field.key) IS DISTINCT FROM cardinality(t.player_names)
       ) OR EXISTS (
         SELECT 1 FROM unnest(ARRAY['top4Items', 'deaths', 'sumDeaths']) AS field(key)
         WHERE jsonb_array_length(s.state -> 'stats' -> field.key) IS DISTINCT FROM cardinality(t.player_names)
       )
  ) THEN
    RAISE EXCEPTION 'Invalid tracker state, summary or player arrays';
  END IF;
END $$;
