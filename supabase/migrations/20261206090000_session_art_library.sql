-- Coach-uploaded anatomy images for the session card (2026-12-06).
--
-- Besides the built-in illustrations, the coach can upload their own character image (e.g. «الصدر والأرجل
-- الأمامية») once, name it, and pick it for any session. Files live in the public `program-covers` bucket
-- under `session-art/`; this table is the named gallery. A session using an image stores
-- muscle_focus = 'coach:img:<storage path>' (copied into client snapshots like every other coach choice),
-- so the client needs no lookup to show it. Removing an image only hides it from the gallery; sessions that
-- already use it keep showing it.

BEGIN;

CREATE TABLE IF NOT EXISTS public.session_art_library (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name_ar TEXT NOT NULL CHECK (length(btrim(name_ar)) BETWEEN 1 AND 40),
  storage_path TEXT NOT NULL UNIQUE CHECK (storage_path ~ '^session-art/[A-Za-z0-9_-]+\.(webp|png|jpg)$'),
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  archived_at TIMESTAMPTZ
);
ALTER TABLE public.session_art_library ENABLE ROW LEVEL SECURITY;
-- No table policies: reads and writes go through the admin RPCs below.

CREATE OR REPLACE FUNCTION public.admin_session_art_list()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public._require_staff_permission('training.manage');
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name_ar, 'path', a.storage_path) ORDER BY a.created_at)
    FROM public.session_art_library a WHERE a.archived_at IS NULL), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.admin_session_art_list() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_session_art_list() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_session_art_add(p_name TEXT, p_path TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_admin UUID;
  v_name TEXT := NULLIF(btrim(COALESCE(p_name, '')), '');
  v_id UUID;
BEGIN
  v_admin := public._require_staff_permission('training.manage');
  IF v_name IS NULL OR length(v_name) > 40 THEN RAISE EXCEPTION 'invalid_art_name' USING ERRCODE = '22023'; END IF;
  IF COALESCE(p_path, '') !~ '^session-art/[A-Za-z0-9_-]+\.(webp|png|jpg)$' THEN
    RAISE EXCEPTION 'invalid_art' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.session_art_library (name_ar, storage_path, created_by)
  VALUES (v_name, p_path, v_admin) RETURNING id INTO v_id;
  PERFORM public._write_audit_event(v_admin, v_admin, 'session_art_added', jsonb_build_object(
    'id', v_id, 'name', v_name, 'path', p_path));
  RETURN jsonb_build_object('id', v_id, 'name', v_name, 'path', p_path);
END;
$$;
REVOKE ALL ON FUNCTION public.admin_session_art_add(TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_session_art_add(TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_session_art_remove(p_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_admin UUID;
BEGIN
  v_admin := public._require_staff_permission('training.manage');
  UPDATE public.session_art_library SET archived_at = now() WHERE id = p_id AND archived_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'art_not_found' USING ERRCODE = 'P0002'; END IF;
  PERFORM public._write_audit_event(v_admin, v_admin, 'session_art_removed', jsonb_build_object('id', p_id));
  RETURN jsonb_build_object('ok', true);
END;
$$;
REVOKE ALL ON FUNCTION public.admin_session_art_remove(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_session_art_remove(UUID) TO authenticated;

-- Same as 20261205090000, plus p_art = 'img:<path>' for an image from the gallery.
CREATE OR REPLACE FUNCTION public.admin_program_set_day_look(
  p_template_id UUID,
  p_day_number INT,
  p_title TEXT,
  p_art TEXT
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_admin UUID;
  v_title TEXT := NULLIF(btrim(COALESCE(p_title, '')), '');
  v_art TEXT := COALESCE(NULLIF(btrim(COALESCE(p_art, '')), ''), 'auto');
  v_count INT;
BEGIN
  v_admin := public._require_staff_permission('training.manage');
  IF NOT EXISTS (SELECT 1 FROM public.program_templates WHERE id = p_template_id AND archived_at IS NULL) THEN
    RAISE EXCEPTION 'program_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF v_title IS NOT NULL AND length(v_title) > 40 THEN
    RAISE EXCEPTION 'invalid_day_title' USING ERRCODE = '22023';
  END IF;
  IF v_art LIKE 'img:%' THEN
    IF NOT EXISTS (SELECT 1 FROM public.session_art_library
                   WHERE storage_path = substr(v_art, 5) AND archived_at IS NULL) THEN
      RAISE EXCEPTION 'invalid_art' USING ERRCODE = '22023';
    END IF;
  ELSIF v_art NOT IN ('auto', 'chest', 'chest-triceps', 'back', 'back-biceps', 'shoulders', 'arms', 'legs',
                      'glutes', 'upper', 'full-body', 'core') THEN
    RAISE EXCEPTION 'invalid_art' USING ERRCODE = '22023';
  END IF;

  UPDATE public.program_template_days d
  SET title_ar = COALESCE(v_title, 'اليوم ' || p_day_number),
      muscle_focus = 'coach:' || v_art
  FROM public.program_template_weeks w
  WHERE d.week_id = w.id AND w.template_id = p_template_id AND d.day_number = p_day_number
    AND d.day_type::text <> 'rest';
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count = 0 THEN RAISE EXCEPTION 'session_not_found' USING ERRCODE = 'P0002'; END IF;

  UPDATE public.program_templates SET updated_at = now() WHERE id = p_template_id;
  PERFORM public._write_audit_event(v_admin, v_admin, 'program_session_look_changed', jsonb_build_object(
    'template_id', p_template_id, 'day_number', p_day_number, 'title', v_title, 'art', v_art));
  RETURN jsonb_build_object('ok', true);
END;
$$;

COMMIT;
