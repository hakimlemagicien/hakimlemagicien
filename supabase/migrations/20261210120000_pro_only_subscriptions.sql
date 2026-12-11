-- MAAKFIT — one paid membership at launch (owner decision 2026-12-10).
--
-- * PRO (tier 'premium') is the only membership on sale, with every feature incl. coach chat.
-- * BASIC (essential) and VIP stay in the database with their permissions; they are only hidden
--   from sale (membership_tiers.for_sale / visible) and can be switched back on from the admin.
-- * One membership, three durations (1 / 3 / 6 months). Prices, promotions and promo codes stay in
--   product_prices / product_promotions / promo_codes (admin-managed, never in code).
-- * The welcome offer that was hard-coded in _manual_payment_quote becomes admin-managed promotions
--   (audience 'new_signup_48h') with the same amounts, so nothing changes for clients.
-- * Promo codes reach the payment request; the redemption is written once, when it is activated.
-- * Paywall content (texts, features, before/after stories) and a conversion funnel are admin-managed.
-- Existing members, payments and memberships are not modified.

-- ---------------------------------------------------------------------------
-- 1. Durations: monthly allowed everywhere; currency per price row
-- ---------------------------------------------------------------------------
ALTER TABLE public.product_prices DROP CONSTRAINT IF EXISTS product_prices_term_months_check;
ALTER TABLE public.product_prices ADD CONSTRAINT product_prices_term_months_check CHECK (term_months IN (1, 3, 6));
ALTER TABLE public.product_prices DROP CONSTRAINT IF EXISTS product_prices_currency_check;
ALTER TABLE public.product_prices ADD CONSTRAINT product_prices_currency_check CHECK (currency ~ '^[A-Z]{3}$');

ALTER TABLE public.product_promotions DROP CONSTRAINT IF EXISTS product_promotions_term_months_check;
ALTER TABLE public.product_promotions ADD CONSTRAINT product_promotions_term_months_check CHECK (term_months IN (1, 3, 6));
ALTER TABLE public.product_promotions
  ADD COLUMN IF NOT EXISTS audience TEXT NOT NULL DEFAULT 'all';
ALTER TABLE public.product_promotions DROP CONSTRAINT IF EXISTS product_promotions_audience_check;
ALTER TABLE public.product_promotions
  ADD CONSTRAINT product_promotions_audience_check CHECK (audience IN ('all', 'new_signup_48h'));

ALTER TABLE public.promo_codes DROP CONSTRAINT IF EXISTS promo_codes_terms_supported;
ALTER TABLE public.promo_codes ADD CONSTRAINT promo_codes_terms_supported CHECK (terms <@ ARRAY[1, 3, 6]::INTEGER[]);
ALTER TABLE public.promo_codes ALTER COLUMN plans SET DEFAULT ARRAY['premium']::TEXT[];
ALTER TABLE public.promo_codes ALTER COLUMN terms SET DEFAULT ARRAY[1, 3, 6]::INTEGER[];

ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS promo_code_id UUID REFERENCES public.promo_codes(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS promo_code TEXT,
  ADD COLUMN IF NOT EXISTS discount_amount NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS promotion_id UUID REFERENCES public.product_promotions(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS promo_code_redemptions_reference_unique
  ON public.promo_code_redemptions (checkout_reference) WHERE checkout_reference IS NOT NULL;

-- Former hard-coded welcome offer, now editable in «الأسعار والعروض». PRO has none: its launch
-- prices ($95 / $160) are already below the old PRO welcome amounts.
INSERT INTO public.product_promotions (name, plan, term_months, promotional_price, starts_at, ends_at, status, audience, published_at)
SELECT v.name, v.plan, v.term, v.price, now(), '2030-12-31 23:59:59+00', 'active', 'new_signup_48h', now()
FROM (VALUES
  ('عرض الترحيب 48 ساعة — BASIC 3 أشهر', 'essential', 3, 69::NUMERIC),
  ('عرض الترحيب 48 ساعة — BASIC 6 أشهر', 'essential', 6, 119::NUMERIC)
) AS v(name, plan, term, price)
WHERE NOT EXISTS (SELECT 1 FROM public.product_promotions p WHERE p.audience = 'new_signup_48h');

-- BASIC monthly (39$) was hard-coded too: kept as a published price so existing behaviour is unchanged.
INSERT INTO public.product_prices (plan, term_months, currency, amount, status, version, published_at)
SELECT 'essential', 1, 'USD', 39, 'published', 1, now()
WHERE NOT EXISTS (SELECT 1 FROM public.product_prices WHERE plan = 'essential' AND term_months = 1);

-- ---------------------------------------------------------------------------
-- 2. Sale settings per membership (admin switches, no code change to bring BASIC/VIP back)
-- ---------------------------------------------------------------------------
ALTER TABLE public.membership_tiers
  ADD COLUMN IF NOT EXISTS for_sale BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS visible BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS sale_terms INTEGER[] NOT NULL DEFAULT ARRAY[1, 3, 6]::INTEGER[],
  ADD COLUMN IF NOT EXISTS recommended_term INTEGER,
  ADD COLUMN IF NOT EXISTS best_value_term INTEGER,
  ADD COLUMN IF NOT EXISTS display_name TEXT;

UPDATE public.membership_tiers SET
  for_sale = (tier = 'premium'),
  visible = (tier = 'premium'),
  sale_terms = ARRAY[1, 3, 6]::INTEGER[],
  recommended_term = CASE WHEN tier = 'premium' THEN 3 ELSE recommended_term END,
  display_name = COALESCE(display_name, CASE tier WHEN 'essential' THEN 'BASIC' WHEN 'premium' THEN 'PRO' WHEN 'vip' THEN 'VIP' ELSE NULL END)
WHERE tier IN ('essential', 'premium', 'vip');

-- PRO = every feature of the app, coach chat included (same capability set as VIP).
UPDATE public.membership_tiers t
SET features = v.features, updated_at = now()
FROM public.membership_tiers v
WHERE t.tier = 'premium' AND v.tier = 'vip';

-- ---------------------------------------------------------------------------
-- 3. One quote for paywall, checkout and payment request (server only)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._subscription_quote(p_user UUID, p_tier TEXT, p_term INT, p_code TEXT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tier TEXT := lower(btrim(COALESCE(p_tier, '')));
  v_price public.product_prices%ROWTYPE;
  v_promo public.product_promotions%ROWTYPE;
  v_code public.promo_codes%ROWTYPE;
  v_settings public.product_runtime_settings%ROWTYPE;
  v_new_signup BOOLEAN := false;
  v_after_promo NUMERIC;
  v_final NUMERIC;
  v_code_status TEXT := NULL;
  v_created TIMESTAMPTZ;
  v_current_tier TEXT;
  v_uses BIGINT;
  v_raw_code TEXT := NULLIF(upper(regexp_replace(btrim(COALESCE(p_code, '')), '\s+', '', 'g')), '');
BEGIN
  SELECT * INTO v_price FROM public.product_prices
  WHERE plan = v_tier AND term_months = p_term AND status = 'published'
  ORDER BY version DESC LIMIT 1;
  IF NOT FOUND OR v_price.amount <= 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'price_not_configured', 'tier', v_tier, 'term_months', p_term);
  END IF;

  SELECT * INTO v_settings FROM public.product_runtime_settings WHERE singleton = true;

  IF p_user IS NOT NULL THEN
    SELECT pr.created_at INTO v_created FROM public.profiles pr WHERE pr.id = p_user;
    SELECT m.tier INTO v_current_tier FROM public._resolve_active_membership(p_user) m;
    v_new_signup := COALESCE(v_current_tier, 'free') = 'free'
      AND v_created IS NOT NULL AND v_created > now() - interval '48 hours';
  END IF;

  v_after_promo := v_price.amount;
  IF NOT COALESCE(v_settings.promotions_paused, false) THEN
    SELECT * INTO v_promo FROM public.product_promotions
    WHERE plan = v_tier AND term_months = p_term AND status = 'active'
      AND now() >= starts_at AND now() < ends_at
      AND (audience = 'all' OR (audience = 'new_signup_48h' AND v_new_signup))
    ORDER BY promotional_price ASC, created_at DESC LIMIT 1;
    IF FOUND AND v_promo.promotional_price < v_price.amount THEN
      v_after_promo := v_promo.promotional_price;
    ELSE
      v_promo := NULL;
    END IF;
  END IF;
  v_final := v_after_promo;

  IF v_raw_code IS NOT NULL THEN
    SELECT * INTO v_code FROM public.promo_codes WHERE upper(code) = v_raw_code LIMIT 1;
    IF NOT FOUND OR v_code.status <> 'active' OR now() < v_code.starts_at THEN
      v_code_status := 'invalid';
    ELSIF v_code.expires_at IS NOT NULL AND now() >= v_code.expires_at THEN
      v_code_status := 'expired';
    ELSIF NOT v_tier = ANY (v_code.plans) OR NOT p_term = ANY (v_code.terms) THEN
      v_code_status := 'not_applicable';
    ELSE
      SELECT count(*) INTO v_uses FROM public.promo_code_redemptions WHERE promo_code_id = v_code.id;
      IF v_code.max_total_uses IS NOT NULL AND v_uses >= v_code.max_total_uses THEN
        v_code_status := 'limit_reached';
      ELSIF p_user IS NOT NULL AND v_code.one_use_per_client AND EXISTS (
        SELECT 1 FROM public.promo_code_redemptions WHERE promo_code_id = v_code.id AND client_id = p_user) THEN
        v_code_status := 'already_used';
      ELSIF v_code.new_clients_only AND p_user IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.memberships m WHERE m.user_id = p_user AND lower(COALESCE(m.tier::TEXT, 'free')) <> 'free') THEN
        v_code_status := 'new_clients_only';
      ELSE
        v_code_status := 'applied';
        IF v_code.discount_type = 'percent' THEN
          v_final := round(v_after_promo * (1 - v_code.discount_value / 100), 2);
        ELSE
          v_final := GREATEST(0, v_after_promo - v_code.discount_value);
        END IF;
      END IF;
    END IF;
    IF v_code_status <> 'applied' THEN v_code := NULL; END IF;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'tier', v_tier,
    'term_months', p_term,
    'currency', v_price.currency,
    'base_amount', v_price.amount,
    'promo_amount', v_after_promo,
    'final_amount', v_final,
    'discount_amount', v_after_promo - v_final,
    'promotion', CASE WHEN v_promo.id IS NULL THEN NULL ELSE jsonb_build_object(
      'id', v_promo.id, 'name', v_promo.name, 'ends_at', v_promo.ends_at, 'audience', v_promo.audience) END,
    'promo_code', CASE WHEN v_code.id IS NULL THEN NULL ELSE jsonb_build_object(
      'id', v_code.id, 'code', v_code.code, 'discount_type', v_code.discount_type, 'discount_value', v_code.discount_value) END,
    'code_status', v_code_status
  );
END;
$$;
REVOKE ALL ON FUNCTION public._subscription_quote(UUID, TEXT, INT, TEXT) FROM PUBLIC, anon, authenticated;

-- Old helper keeps its signature (get_payment_quote, admin tools) but reads the same managed data.
CREATE OR REPLACE FUNCTION public._manual_payment_quote(p_user UUID, p_tier TEXT, p_term INT)
RETURNS TABLE (amount NUMERIC, regular_amount NUMERIC, welcome_offer BOOLEAN)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  q JSONB;
BEGIN
  IF lower(btrim(COALESCE(p_tier, ''))) NOT IN ('essential', 'premium', 'vip') THEN
    RAISE EXCEPTION 'invalid_membership_tier' USING ERRCODE = '22023';
  END IF;
  IF p_term NOT IN (1, 3, 6) THEN
    RAISE EXCEPTION 'invalid_billing_period' USING ERRCODE = '22023';
  END IF;
  q := public._subscription_quote(p_user, p_tier, p_term, NULL);
  IF NOT (q->>'ok')::BOOLEAN THEN
    RAISE EXCEPTION 'price_not_configured' USING ERRCODE = '55000';
  END IF;
  RETURN QUERY SELECT (q->>'final_amount')::NUMERIC, (q->>'base_amount')::NUMERIC,
    COALESCE(q->'promotion'->>'audience' = 'new_signup_48h', false);
END;
$$;
REVOKE ALL ON FUNCTION public._manual_payment_quote(UUID, TEXT, INT) FROM PUBLIC, anon, authenticated;

-- Public resolver (marketing pages) reads the same data, monthly included.
CREATE OR REPLACE FUNCTION public.resolve_public_offer(p_plan TEXT, p_term_months INTEGER, p_code TEXT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_settings public.product_runtime_settings%ROWTYPE;
  q JSONB;
BEGIN
  SELECT * INTO v_settings FROM public.product_runtime_settings WHERE singleton = true;
  IF COALESCE(v_settings.checkout_paused, false) THEN RETURN jsonb_build_object('ok', false, 'code', 'CHECKOUT_PAUSED'); END IF;
  q := public._subscription_quote(auth.uid(), p_plan, p_term_months, p_code);
  IF NOT (q->>'ok')::BOOLEAN THEN RETURN jsonb_build_object('ok', false, 'code', 'PRICE_NOT_FOUND'); END IF;
  IF NULLIF(btrim(COALESCE(p_code, '')), '') IS NOT NULL AND q->>'code_status' <> 'applied' THEN
    RETURN jsonb_build_object('ok', false, 'code', CASE q->>'code_status'
        WHEN 'limit_reached' THEN 'PROMO_CODE_LIMIT_REACHED' WHEN 'already_used' THEN 'PROMO_CODE_ALREADY_USED'
        WHEN 'new_clients_only' THEN 'PROMO_CODE_NEW_CLIENTS_ONLY' ELSE 'PROMO_CODE_INVALID' END,
      'base_amount', q->'base_amount', 'final_amount', q->'promo_amount');
  END IF;
  RETURN jsonb_build_object('ok', true, 'code', 'OFFER_VALID', 'plan', q->>'tier', 'term_months', p_term_months,
    'currency', q->>'currency', 'base_amount', q->'base_amount', 'final_amount', q->'final_amount',
    'promotion', q->'promotion', 'promo_code', q->'promo_code', 'validated_at', now());
END;
$$;
REVOKE ALL ON FUNCTION public.resolve_public_offer(TEXT, INTEGER, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_public_offer(TEXT, INTEGER, TEXT) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.admin_save_base_price(p_payload JSONB)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_admin UUID; v_plan TEXT; v_term INT; v_amount NUMERIC; v_status TEXT; v_version INT; v_id UUID; v_currency TEXT;
BEGIN
  v_admin := public._require_admin();
  v_plan := lower(btrim(COALESCE(p_payload->>'plan','')));
  v_term := NULLIF(p_payload->>'term_months','')::INT;
  v_amount := NULLIF(p_payload->>'amount','')::NUMERIC;
  v_status := COALESCE(NULLIF(p_payload->>'status',''),'draft');
  v_currency := upper(COALESCE(NULLIF(btrim(p_payload->>'currency'),''),'USD'));
  IF v_plan NOT IN ('essential','premium','vip') OR v_term NOT IN (1,3,6) OR v_amount IS NULL OR v_amount < 0
     OR v_status NOT IN ('draft','published') OR v_currency !~ '^[A-Z]{3}$' THEN
    RAISE EXCEPTION 'invalid_price_payload' USING ERRCODE='22023';
  END IF;
  SELECT COALESCE(max(version),0)+1 INTO v_version FROM public.product_prices WHERE plan=v_plan AND term_months=v_term;
  IF v_status='published' THEN UPDATE public.product_prices SET status='archived',updated_at=now() WHERE plan=v_plan AND term_months=v_term AND status='published'; END IF;
  INSERT INTO public.product_prices(plan,term_months,currency,amount,status,version,published_at,updated_by)
  VALUES(v_plan,v_term,v_currency,v_amount,v_status,v_version,CASE WHEN v_status='published' THEN now() END,v_admin) RETURNING id INTO v_id;
  PERFORM public._write_audit_event(v_admin,v_admin,'base_price_changed',jsonb_build_object('id',v_id,'plan',v_plan,'term_months',v_term,'amount',v_amount,'currency',v_currency,'status',v_status,'version',v_version));
  RETURN (SELECT to_jsonb(p) FROM public.product_prices p WHERE p.id=v_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_save_promotion(p_payload JSONB)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_admin UUID; v_id UUID; v_row public.product_promotions%ROWTYPE;
BEGIN
  v_admin := public._require_admin();
  v_id := NULLIF(p_payload->>'id','')::UUID;
  INSERT INTO public.product_promotions(id,name,plan,term_months,promotional_price,starts_at,ends_at,status,audience,created_by,published_at)
  VALUES(COALESCE(v_id,gen_random_uuid()),btrim(p_payload->>'name'),lower(p_payload->>'plan'),(p_payload->>'term_months')::INT,(p_payload->>'promotional_price')::NUMERIC,(p_payload->>'starts_at')::TIMESTAMPTZ,(p_payload->>'ends_at')::TIMESTAMPTZ,COALESCE(p_payload->>'status','draft'),COALESCE(NULLIF(p_payload->>'audience',''),'all'),v_admin,CASE WHEN p_payload->>'status'='active' THEN now() END)
  ON CONFLICT(id) DO UPDATE SET name=EXCLUDED.name,plan=EXCLUDED.plan,term_months=EXCLUDED.term_months,promotional_price=EXCLUDED.promotional_price,starts_at=EXCLUDED.starts_at,ends_at=EXCLUDED.ends_at,status=EXCLUDED.status,audience=COALESCE(NULLIF(p_payload->>'audience',''),public.product_promotions.audience),published_at=CASE WHEN EXCLUDED.status='active' THEN COALESCE(public.product_promotions.published_at,now()) ELSE public.product_promotions.published_at END,updated_at=now()
  RETURNING * INTO v_row;
  PERFORM public._write_audit_event(v_admin,v_admin,'promotion_saved',jsonb_build_object('id',v_row.id,'name',v_row.name,'status',v_row.status));
  RETURN to_jsonb(v_row);
END;
$$;

-- ---------------------------------------------------------------------------
-- 4. Paywall content (admin-managed) + before/after stories
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.paywall_settings (
  singleton BOOLEAN PRIMARY KEY DEFAULT true CHECK (singleton),
  tagline_ar TEXT NOT NULL DEFAULT 'كل ما تحتاجه لتحقيق هدفك',
  cta_note_ar TEXT NOT NULL DEFAULT 'عضوية واحدة · جميع المميزات',
  top_features JSONB NOT NULL DEFAULT '[
    {"icon":"dumbbell","label":"تدريب شخصي"},
    {"icon":"salad","label":"تغذية مخصصة"},
    {"icon":"message","label":"دردشة مع الكوتش"}
  ]'::jsonb,
  all_features JSONB NOT NULL DEFAULT '[
    "برنامج تدريبي مخصص حسب هدفك",
    "برنامج تغذية مخصص",
    "تتبع الأداء والتطور والنتائج",
    "استبدال التمارين والوجبات",
    "الوصول الكامل إلى مكتبة التمارين",
    "تعديل البرامج التدريبية والغذائية",
    "متابعة شخصية من الكوتش",
    "دردشة مباشرة مع الكوتش",
    "الدعم والمساعدة"
  ]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by UUID
);
INSERT INTO public.paywall_settings (singleton) VALUES (true) ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS public.paywall_success_stories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  audience_gender TEXT NOT NULL DEFAULT 'male' CHECK (audience_gender IN ('male', 'female')),
  first_name TEXT,
  before_path TEXT NOT NULL,
  after_path TEXT NOT NULL,
  result_ar TEXT NOT NULL CHECK (char_length(btrim(result_ar)) BETWEEN 2 AND 60),
  duration_ar TEXT CHECK (duration_ar IS NULL OR char_length(duration_ar) <= 40),
  consent_confirmed BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT false,
  sort_order INT NOT NULL DEFAULT 100,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by UUID,
  -- A real result is shown only with the person's consent.
  CONSTRAINT paywall_story_consent CHECK (NOT is_active OR consent_confirmed)
);

ALTER TABLE public.paywall_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.paywall_success_stories ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.paywall_settings, public.paywall_success_stories FROM anon, authenticated;
GRANT ALL ON public.paywall_settings, public.paywall_success_stories TO service_role;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('paywall-stories', 'paywall-stories', true, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "paywall_stories_admin_write" ON storage.objects;
CREATE POLICY "paywall_stories_admin_write" ON storage.objects
  FOR ALL TO authenticated
  USING (bucket_id = 'paywall-stories' AND public.has_role(auth.uid(), 'admin'))
  WITH CHECK (bucket_id = 'paywall-stories' AND public.has_role(auth.uid(), 'admin'));

-- ---------------------------------------------------------------------------
-- 5. Client: the paywall in one call
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_subscription_paywall(p_code TEXT DEFAULT NULL, p_gender TEXT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user UUID := auth.uid();
  v_settings public.paywall_settings%ROWTYPE;
  v_pay public.payment_settings%ROWTYPE;
  v_tier public.membership_tiers%ROWTYPE;
  v_monthly NUMERIC;
  v_terms JSONB := '[]'::jsonb;
  v_term INT;
  q JSONB;
  v_best INT;
  v_best_monthly NUMERIC;
  v_final NUMERIC;
  v_code_status TEXT;
  v_gender TEXT := CASE WHEN lower(COALESCE(p_gender, '')) = 'female' THEN 'female' ELSE 'male' END;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_settings FROM public.paywall_settings WHERE singleton;
  SELECT * INTO v_pay FROM public.payment_settings WHERE singleton;

  -- The membership on sale (PRO at launch; first visible + for_sale tier by rank otherwise).
  SELECT * INTO v_tier FROM public.membership_tiers
  WHERE for_sale AND visible AND NOT is_free
  ORDER BY (tier = 'premium') DESC, sort_order LIMIT 1;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('available', false);
  END IF;

  SELECT amount INTO v_monthly FROM public.product_prices
  WHERE plan = v_tier.tier AND term_months = 1 AND status = 'published' ORDER BY version DESC LIMIT 1;

  FOREACH v_term IN ARRAY (SELECT ARRAY(SELECT unnest(v_tier.sale_terms) ORDER BY 1 DESC)) LOOP
    q := public._subscription_quote(v_user, v_tier.tier, v_term, p_code);
    CONTINUE WHEN NOT (q->>'ok')::BOOLEAN;
    v_final := (q->>'final_amount')::NUMERIC;
    IF p_code IS NOT NULL AND NULLIF(btrim(p_code), '') IS NOT NULL THEN
      -- Report the best status across terms (applied wins).
      v_code_status := CASE WHEN v_code_status = 'applied' OR q->>'code_status' = 'applied' THEN 'applied'
                            ELSE COALESCE(v_code_status, q->>'code_status') END;
    END IF;
    v_terms := v_terms || jsonb_build_array(q || jsonb_build_object(
      'monthly_amount', round(v_final / v_term, 2),
      -- Real saving vs paying the monthly price every month (only when a monthly price exists).
      'save_pct', CASE WHEN v_monthly IS NOT NULL AND v_term > 1 AND v_monthly * v_term > v_final
                       THEN floor((1 - v_final / (v_monthly * v_term)) * 100) END,
      'recommended', v_term = v_tier.recommended_term
    ));
  END LOOP;

  -- Best value = lowest real monthly cost, only if it is really below the reference (the monthly
  -- price, or the most expensive duration per month when there is no monthly price).
  SELECT (t->>'term_months')::INT, (t->>'monthly_amount')::NUMERIC INTO v_best, v_best_monthly
  FROM jsonb_array_elements(v_terms) t
  WHERE (t->>'term_months')::INT > 1
  ORDER BY (t->>'monthly_amount')::NUMERIC ASC, (t->>'term_months')::INT DESC LIMIT 1;
  IF v_best IS NOT NULL AND v_best_monthly >= COALESCE(v_monthly,
       (SELECT max((t->>'monthly_amount')::NUMERIC) FROM jsonb_array_elements(v_terms) t)) THEN
    v_best := NULL;
  END IF;
  v_best := COALESCE(v_tier.best_value_term, v_best);
  SELECT COALESCE(jsonb_agg(t || jsonb_build_object('best_value', COALESCE((t->>'term_months')::INT = v_best, false))), '[]'::jsonb)
  INTO v_terms FROM jsonb_array_elements(v_terms) t;

  RETURN jsonb_build_object(
    'available', jsonb_array_length(v_terms) > 0,
    'accepting_payments', COALESCE(v_pay.accepting_payments, false),
    'tier', v_tier.tier,
    'display_name', COALESCE(v_tier.display_name, upper(v_tier.tier)),
    'tagline_ar', v_settings.tagline_ar,
    'cta_note_ar', v_settings.cta_note_ar,
    'top_features', v_settings.top_features,
    'all_features', v_settings.all_features,
    'recommended_term', v_tier.recommended_term,
    'terms', v_terms,
    'code_status', v_code_status,
    -- Real end of the welcome offer (48h after signup) for an honest countdown; null otherwise.
    'offer_expires_at', CASE WHEN EXISTS (
        SELECT 1 FROM jsonb_array_elements(v_terms) t WHERE t->'promotion'->>'audience' = 'new_signup_48h')
      THEN (SELECT pr.created_at + interval '48 hours' FROM public.profiles pr WHERE pr.id = v_user) END,
    'offer_name', (SELECT t->'promotion'->>'name' FROM jsonb_array_elements(v_terms) t WHERE t->'promotion' IS NOT NULL AND jsonb_typeof(t->'promotion') = 'object' LIMIT 1),
    'stories', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', s.id, 'first_name', s.first_name, 'before_path', s.before_path, 'after_path', s.after_path,
        'result_ar', s.result_ar, 'duration_ar', s.duration_ar) ORDER BY s.sort_order, s.created_at)
      FROM public.paywall_success_stories s
      WHERE s.is_active AND s.consent_confirmed AND s.audience_gender = v_gender
    ), '[]'::jsonb)
  );
END;
$$;
GRANT EXECUTE ON FUNCTION public.get_subscription_paywall(TEXT, TEXT) TO authenticated;

-- ---------------------------------------------------------------------------
-- 6. Payment request: promo code + only memberships on sale (renewing your own tier still works)
-- ---------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.create_payment_request(TEXT, INT, TEXT, UUID);
CREATE OR REPLACE FUNCTION public.create_payment_request(
  p_tier TEXT,
  p_term_months INT,
  p_method_key TEXT,
  p_bank_account_id UUID DEFAULT NULL,
  p_promo_code TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user UUID := auth.uid();
  v_tier TEXT := lower(btrim(COALESCE(p_tier, '')));
  v_method TEXT := lower(btrim(COALESCE(p_method_key, '')));
  v_settings public.payment_settings%ROWTYPE;
  v_method_row public.payment_method_settings%ROWTYPE;
  v_bank public.payment_bank_accounts%ROWTYPE;
  v_current public.memberships%ROWTYPE;
  v_existing public.payments%ROWTYPE;
  v_row public.payments%ROWTYPE;
  v_tier_row public.membership_tiers%ROWTYPE;
  v_ref TEXT;
  v_profile RECORD;
  q JSONB;
  v_amount NUMERIC;
  v_code_id UUID;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;

  SELECT * INTO v_settings FROM public.payment_settings WHERE singleton;
  IF NOT COALESCE(v_settings.accepting_payments, false) THEN
    RAISE EXCEPTION 'payments_not_accepting' USING ERRCODE = '55000';
  END IF;

  SELECT * INTO v_method_row FROM public.payment_method_settings WHERE key = v_method;
  IF NOT FOUND OR NOT v_method_row.enabled OR v_method_row.status <> 'available' OR v_method_row.kind <> 'manual' THEN
    RAISE EXCEPTION 'payment_method_unavailable' USING ERRCODE = '55000';
  END IF;

  IF v_method = 'bank_transfer' THEN
    SELECT * INTO v_bank FROM public.payment_bank_accounts WHERE id = p_bank_account_id AND is_active;
    IF NOT FOUND THEN RAISE EXCEPTION 'bank_account_required' USING ERRCODE = '22023'; END IF;
  END IF;

  SELECT * INTO v_current FROM public._resolve_active_membership(v_user);

  -- Only memberships on sale; a member may still renew the membership they already have.
  SELECT * INTO v_tier_row FROM public.membership_tiers WHERE tier = v_tier;
  IF NOT FOUND OR v_tier_row.is_free THEN
    RAISE EXCEPTION 'invalid_membership_tier' USING ERRCODE = '22023';
  END IF;
  IF NOT (v_tier_row.for_sale AND p_term_months = ANY (v_tier_row.sale_terms))
     AND NOT (v_current.id IS NOT NULL AND v_current.tier = v_tier) THEN
    RAISE EXCEPTION 'membership_not_on_sale' USING ERRCODE = '55000';
  END IF;

  IF v_current.id IS NOT NULL AND v_current.tier <> 'free'
     AND (v_current.ends_at IS NULL OR v_current.ends_at > now())
     AND public._tier_rank(v_tier) < public._tier_rank(v_current.tier) THEN
    RAISE EXCEPTION 'downgrade_not_supported' USING ERRCODE = '55000';
  END IF;

  IF p_term_months NOT IN (1, 3, 6) THEN
    RAISE EXCEPTION 'invalid_billing_period' USING ERRCODE = '22023';
  END IF;
  q := public._subscription_quote(v_user, v_tier, p_term_months, p_promo_code);
  IF NOT (q->>'ok')::BOOLEAN THEN
    RAISE EXCEPTION 'price_not_configured' USING ERRCODE = '55000';
  END IF;
  IF NULLIF(btrim(COALESCE(p_promo_code, '')), '') IS NOT NULL AND q->>'code_status' <> 'applied' THEN
    RAISE EXCEPTION 'promo_code_%', q->>'code_status' USING ERRCODE = '22023';
  END IF;
  v_amount := (q->>'final_amount')::NUMERIC;
  v_code_id := NULLIF(q->'promo_code'->>'id', '')::UUID;

  PERFORM pg_advisory_xact_lock(hashtext('payment_request:' || v_user::text));

  SELECT * INTO v_existing FROM public.payments
  WHERE user_id = v_user AND reference_code IS NOT NULL AND status IN ('pending', 'submitted')
  ORDER BY created_at DESC LIMIT 1;

  IF FOUND THEN
    IF v_existing.status = 'submitted' THEN
      RAISE EXCEPTION 'request_under_review' USING ERRCODE = '55000';
    END IF;
    IF v_existing.tier = v_tier AND v_existing.billing_period_months = p_term_months
       AND v_existing.method_key = v_method AND v_existing.amount = v_amount
       AND v_existing.promo_code_id IS NOT DISTINCT FROM v_code_id
       AND v_existing.bank_account_id IS NOT DISTINCT FROM (CASE WHEN v_method = 'bank_transfer' THEN p_bank_account_id END) THEN
      RETURN public._payment_request_json(v_existing);
    END IF;
    UPDATE public.payments
    SET status = 'cancelled', cancelled_at = now(), admin_note = 'استُبدل بطلب جديد من العميل', updated_at = now()
    WHERE id = v_existing.id;
  END IF;

  LOOP
    v_ref := 'MF-' || to_char(now() AT TIME ZONE 'UTC', 'YYMMDD') || '-'
      || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 5));
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.payments WHERE reference_code = v_ref);
  END LOOP;

  SELECT pr.full_name, COALESCE(pr.email, u.email) AS email
  INTO v_profile
  FROM auth.users u LEFT JOIN public.profiles pr ON pr.id = u.id
  WHERE u.id = v_user;

  INSERT INTO public.payments (
    user_id, amount, regular_amount, currency, method, status, provider, tier, billing_period_months,
    reference_code, method_key, bank_account_id, welcome_offer, client_name, client_email,
    promo_code_id, promo_code, discount_amount, promotion_id
  ) VALUES (
    v_user, v_amount, (q->>'base_amount')::NUMERIC, q->>'currency',
    (CASE WHEN v_method = 'bank_transfer' THEN 'bank_transfer' ELSE 'whatsapp' END)::public.payment_method,
    'pending', 'manual', v_tier, p_term_months,
    v_ref, v_method, CASE WHEN v_method = 'bank_transfer' THEN p_bank_account_id END,
    COALESCE(q->'promotion'->>'audience' = 'new_signup_48h', false),
    v_profile.full_name, v_profile.email,
    v_code_id, q->'promo_code'->>'code', NULLIF((q->>'discount_amount')::NUMERIC, 0),
    NULLIF(q->'promotion'->>'id', '')::UUID
  ) RETURNING * INTO v_row;

  PERFORM public._write_audit_event(v_user, v_user, 'payment_request_created',
    jsonb_build_object('payment_id', v_row.id, 'reference', v_ref, 'tier', v_tier,
      'term_months', p_term_months, 'amount', v_amount, 'method', v_method, 'promo_code', q->'promo_code'->>'code'));

  RETURN public._payment_request_json(v_row);
END;
$$;
GRANT EXECUTE ON FUNCTION public.create_payment_request(TEXT, INT, TEXT, UUID, TEXT) TO authenticated;

-- Request JSON: discount + «expired» once the paid period is over.
CREATE OR REPLACE FUNCTION public._payment_request_json(p public.payments)
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'id', p.id,
    'reference_code', p.reference_code,
    'tier', p.tier,
    'term_months', p.billing_period_months,
    'amount', p.amount,
    'regular_amount', p.regular_amount,
    'discount_amount', p.discount_amount,
    'promo_code', p.promo_code,
    'currency', p.currency,
    'welcome_offer', p.welcome_offer,
    'method_key', p.method_key,
    'status', p.status::text,
    'display_status', CASE
      WHEN p.status::text = 'pending' THEN 'awaiting_payment'
      WHEN p.status::text = 'submitted' THEN 'under_review'
      WHEN p.status::text IN ('approved', 'confirmed') AND p.activated_at IS NOT NULL
           AND EXISTS (SELECT 1 FROM public.memberships m WHERE m.id = p.membership_id AND m.ends_at IS NOT NULL AND m.ends_at <= now())
        THEN 'expired'
      WHEN p.status::text IN ('approved', 'confirmed') AND p.activated_at IS NOT NULL THEN 'activated'
      WHEN p.status::text IN ('approved', 'confirmed') THEN 'confirmed'
      ELSE p.status::text
    END,
    'has_proof', p.proof_url IS NOT NULL,
    'bank_account_id', p.bank_account_id,
    'admin_note', CASE WHEN p.status::text IN ('rejected', 'refunded', 'cancelled') THEN p.admin_note ELSE NULL END,
    'membership_starts_at', (SELECT m.starts_at FROM public.memberships m WHERE m.id = p.membership_id),
    'membership_ends_at', (SELECT m.ends_at FROM public.memberships m WHERE m.id = p.membership_id),
    'created_at', p.created_at,
    'submitted_at', p.submitted_at,
    'reviewed_at', p.reviewed_at,
    'activated_at', p.activated_at,
    'paid_at', p.paid_at,
    'cancelled_at', p.cancelled_at,
    'refunded_at', p.refunded_at
  );
$$;
REVOKE ALL ON FUNCTION public._payment_request_json(public.payments) FROM PUBLIC, anon, authenticated;

-- A promo code is counted once, when its payment is activated (never for unpaid requests).
CREATE OR REPLACE FUNCTION public._redeem_promo_on_activation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.activated_at IS NOT NULL AND OLD.activated_at IS NULL AND NEW.promo_code_id IS NOT NULL THEN
    INSERT INTO public.promo_code_redemptions (promo_code_id, client_id, plan, term_months, original_amount, final_amount, checkout_reference)
    VALUES (NEW.promo_code_id, NEW.user_id, NEW.tier, NEW.billing_period_months,
            COALESCE(NEW.regular_amount, NEW.amount), NEW.amount, NEW.reference_code)
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_payments_redeem_promo ON public.payments;
CREATE TRIGGER trg_payments_redeem_promo
  AFTER UPDATE OF activated_at ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public._redeem_promo_on_activation();

-- ---------------------------------------------------------------------------
-- 7. Conversion funnel (no personal or payment details stored)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.subscription_funnel_events (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  event TEXT NOT NULL CHECK (event IN (
    'paywall_viewed', 'term_selected', 'features_expanded', 'promo_applied', 'promo_rejected',
    'subscribe_clicked', 'checkout_viewed', 'method_selected', 'payment_started',
    'proof_submitted', 'whatsapp_opened', 'success_viewed')),
  term_months INT CHECK (term_months IS NULL OR term_months IN (1, 3, 6)),
  method_key TEXT CHECK (method_key IS NULL OR method_key ~ '^[a-z_]{2,30}$'),
  surface TEXT CHECK (surface IS NULL OR surface ~ '^[A-Z_]{2,40}$'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS subscription_funnel_events_created_idx ON public.subscription_funnel_events (created_at DESC, event);
ALTER TABLE public.subscription_funnel_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.subscription_funnel_events FROM anon, authenticated;
GRANT ALL ON public.subscription_funnel_events TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.subscription_funnel_events_id_seq TO service_role;

CREATE OR REPLACE FUNCTION public.track_subscription_event(
  p_event TEXT, p_term_months INT DEFAULT NULL, p_method_key TEXT DEFAULT NULL, p_surface TEXT DEFAULT NULL)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user UUID := auth.uid();
BEGIN
  IF v_user IS NULL THEN RETURN; END IF;
  -- Light rate limit: a client cannot flood the table.
  IF (SELECT count(*) FROM public.subscription_funnel_events
      WHERE user_id = v_user AND created_at > now() - interval '1 minute') >= 60 THEN
    RETURN;
  END IF;
  BEGIN
    INSERT INTO public.subscription_funnel_events (user_id, event, term_months, method_key, surface)
    VALUES (v_user, p_event, p_term_months, NULLIF(lower(btrim(COALESCE(p_method_key, ''))), ''),
            NULLIF(upper(btrim(COALESCE(p_surface, ''))), ''));
  EXCEPTION WHEN check_violation THEN
    RETURN; -- unknown event: ignored, never breaks the paywall
  END;
END;
$$;
GRANT EXECUTE ON FUNCTION public.track_subscription_event(TEXT, INT, TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_subscription_funnel(p_days INT DEFAULT 30)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_since TIMESTAMPTZ := now() - make_interval(days => LEAST(GREATEST(COALESCE(p_days, 30), 1), 365));
  v_steps JSONB;
BEGIN
  PERFORM public._require_admin();
  WITH ev AS (
    SELECT event, count(DISTINCT user_id) AS users FROM public.subscription_funnel_events
    WHERE created_at >= v_since GROUP BY event
  ), pay AS (
    SELECT
      count(DISTINCT user_id) FILTER (WHERE reference_code IS NOT NULL) AS requests,
      count(DISTINCT user_id) FILTER (WHERE status::text IN ('submitted', 'approved', 'confirmed')) AS submitted,
      count(DISTINCT user_id) FILTER (WHERE activated_at IS NOT NULL) AS activated
    FROM public.payments p
    WHERE p.created_at >= v_since AND p.reference_code IS NOT NULL
      -- Same population as the funnel: clients who went through the paywall in this window.
      AND EXISTS (SELECT 1 FROM public.subscription_funnel_events e
                  WHERE e.user_id = p.user_id AND e.created_at >= v_since)
  )
  SELECT jsonb_build_array(
    jsonb_build_object('key', 'paywall_viewed', 'label', 'شاهدوا واجهة الاشتراك', 'users', COALESCE((SELECT users FROM ev WHERE event = 'paywall_viewed'), 0)),
    jsonb_build_object('key', 'subscribe_clicked', 'label', 'ضغطوا «اشترك الآن»', 'users', COALESCE((SELECT users FROM ev WHERE event = 'subscribe_clicked'), 0)),
    jsonb_build_object('key', 'checkout_viewed', 'label', 'وصلوا لشاشة الدفع', 'users', COALESCE((SELECT users FROM ev WHERE event = 'checkout_viewed'), 0)),
    jsonb_build_object('key', 'requests', 'label', 'أنشؤوا طلب اشتراك', 'users', (SELECT requests FROM pay)),
    jsonb_build_object('key', 'submitted', 'label', 'أرسلوا الدفع للتأكيد', 'users', (SELECT submitted FROM pay)),
    jsonb_build_object('key', 'activated', 'label', 'اشتراكات مؤكدة ومفعّلة', 'users', (SELECT activated FROM pay))
  ) INTO v_steps;

  RETURN jsonb_build_object(
    'days', p_days,
    'steps', v_steps,
    'top_term', (SELECT billing_period_months FROM public.payments WHERE created_at >= v_since AND reference_code IS NOT NULL
                 GROUP BY 1 ORDER BY count(*) DESC LIMIT 1),
    'top_method', (SELECT method_key FROM public.payments WHERE created_at >= v_since AND reference_code IS NOT NULL
                   GROUP BY 1 ORDER BY count(*) DESC LIMIT 1),
    'term_choices', COALESCE((SELECT jsonb_object_agg(term_months, n) FROM (
        SELECT term_months, count(DISTINCT user_id) n FROM public.subscription_funnel_events
        WHERE created_at >= v_since AND event = 'term_selected' AND term_months IS NOT NULL GROUP BY 1) t), '{}'::jsonb),
    'events', COALESCE((SELECT jsonb_object_agg(event, users) FROM (
        SELECT event, count(DISTINCT user_id) users FROM public.subscription_funnel_events
        WHERE created_at >= v_since GROUP BY event) e), '{}'::jsonb)
  );
END;
$$;
GRANT EXECUTE ON FUNCTION public.admin_subscription_funnel(INT) TO authenticated;

-- ---------------------------------------------------------------------------
-- 8. Admin: memberships on sale, paywall content, stories
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_get_subscription_catalog()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public._require_admin();
  RETURN jsonb_build_object(
    'tiers', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'tier', t.tier, 'display_name', COALESCE(t.display_name, upper(t.tier)), 'name_ar', t.name_ar,
        'for_sale', t.for_sale, 'visible', t.visible, 'sale_terms', to_jsonb(t.sale_terms),
        'recommended_term', t.recommended_term, 'best_value_term', t.best_value_term,
        'features', t.features,
        'active_members', (SELECT count(*) FROM public.memberships m WHERE m.tier = t.tier AND m.is_active
                           AND (m.ends_at IS NULL OR m.ends_at > now()))
      ) ORDER BY t.sort_order) FROM public.membership_tiers t WHERE NOT t.is_free), '[]'::jsonb),
    'paywall', (SELECT to_jsonb(s) - 'singleton' FROM public.paywall_settings s WHERE singleton),
    'stories', COALESCE((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.audience_gender, s.sort_order, s.created_at)
                         FROM public.paywall_success_stories s), '[]'::jsonb)
  );
END;
$$;
GRANT EXECUTE ON FUNCTION public.admin_get_subscription_catalog() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_save_tier_sale(p_payload JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin UUID := public._require_admin();
  v_tier TEXT := lower(btrim(COALESCE(p_payload->>'tier', '')));
  v_terms INT[];
  v_before JSONB;
  v_row public.membership_tiers%ROWTYPE;
BEGIN
  SELECT to_jsonb(t) INTO v_before FROM public.membership_tiers t WHERE tier = v_tier AND NOT is_free;
  IF v_before IS NULL THEN RAISE EXCEPTION 'invalid_membership_tier' USING ERRCODE = '22023'; END IF;
  IF p_payload ? 'sale_terms' THEN
    v_terms := ARRAY(SELECT DISTINCT x::INT FROM jsonb_array_elements_text(p_payload->'sale_terms') x ORDER BY 1);
    IF cardinality(v_terms) = 0 OR NOT v_terms <@ ARRAY[1, 3, 6] THEN
      RAISE EXCEPTION 'invalid_sale_terms' USING ERRCODE = '22023';
    END IF;
  END IF;

  UPDATE public.membership_tiers SET
    for_sale = COALESCE((p_payload->>'for_sale')::BOOLEAN, for_sale),
    visible = COALESCE((p_payload->>'visible')::BOOLEAN, visible),
    sale_terms = COALESCE(v_terms, sale_terms),
    recommended_term = CASE WHEN p_payload ? 'recommended_term' THEN NULLIF(p_payload->>'recommended_term', '')::INT ELSE recommended_term END,
    best_value_term = CASE WHEN p_payload ? 'best_value_term' THEN NULLIF(p_payload->>'best_value_term', '')::INT ELSE best_value_term END,
    features = CASE WHEN jsonb_typeof(p_payload->'features') = 'object' THEN features || (p_payload->'features') ELSE features END,
    updated_at = now()
  WHERE tier = v_tier
  RETURNING * INTO v_row;

  IF v_row.recommended_term IS NOT NULL AND NOT v_row.recommended_term = ANY (v_row.sale_terms) THEN
    RAISE EXCEPTION 'recommended_term_not_on_sale' USING ERRCODE = '22023';
  END IF;

  PERFORM public._write_audit_event(v_admin, v_admin, 'membership_sale_settings_saved',
    jsonb_build_object('tier', v_tier, 'before', v_before - 'features', 'after', to_jsonb(v_row) - 'features',
      'features_changed', p_payload ? 'features'));
  RETURN to_jsonb(v_row);
END;
$$;
GRANT EXECUTE ON FUNCTION public.admin_save_tier_sale(JSONB) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_save_paywall_settings(p_payload JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin UUID := public._require_admin();
  v_row public.paywall_settings%ROWTYPE;
BEGIN
  IF p_payload ? 'top_features' AND (jsonb_typeof(p_payload->'top_features') <> 'array' OR jsonb_array_length(p_payload->'top_features') <> 3) THEN
    RAISE EXCEPTION 'top_features_must_be_three' USING ERRCODE = '22023';
  END IF;
  IF p_payload ? 'all_features' AND jsonb_typeof(p_payload->'all_features') <> 'array' THEN
    RAISE EXCEPTION 'invalid_all_features' USING ERRCODE = '22023';
  END IF;
  UPDATE public.paywall_settings SET
    tagline_ar = COALESCE(NULLIF(btrim(p_payload->>'tagline_ar'), ''), tagline_ar),
    cta_note_ar = COALESCE(NULLIF(btrim(p_payload->>'cta_note_ar'), ''), cta_note_ar),
    top_features = COALESCE(p_payload->'top_features', top_features),
    all_features = COALESCE(p_payload->'all_features', all_features),
    updated_at = now(), updated_by = v_admin
  WHERE singleton RETURNING * INTO v_row;
  PERFORM public._write_audit_event(v_admin, v_admin, 'paywall_settings_saved', to_jsonb(v_row) - 'singleton');
  RETURN to_jsonb(v_row) - 'singleton';
END;
$$;
GRANT EXECUTE ON FUNCTION public.admin_save_paywall_settings(JSONB) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_save_success_story(p_payload JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin UUID := public._require_admin();
  v_id UUID := NULLIF(p_payload->>'id', '')::UUID;
  v_row public.paywall_success_stories%ROWTYPE;
BEGIN
  INSERT INTO public.paywall_success_stories AS s (
    id, audience_gender, first_name, before_path, after_path, result_ar, duration_ar,
    consent_confirmed, is_active, sort_order, updated_by)
  VALUES (
    COALESCE(v_id, gen_random_uuid()),
    COALESCE(NULLIF(p_payload->>'audience_gender', ''), 'male'),
    NULLIF(btrim(p_payload->>'first_name'), ''),
    btrim(p_payload->>'before_path'), btrim(p_payload->>'after_path'),
    btrim(p_payload->>'result_ar'), NULLIF(btrim(p_payload->>'duration_ar'), ''),
    COALESCE((p_payload->>'consent_confirmed')::BOOLEAN, false),
    COALESCE((p_payload->>'is_active')::BOOLEAN, false),
    COALESCE(NULLIF(p_payload->>'sort_order', '')::INT, 100),
    v_admin)
  ON CONFLICT (id) DO UPDATE SET
    audience_gender = EXCLUDED.audience_gender, first_name = EXCLUDED.first_name,
    before_path = EXCLUDED.before_path, after_path = EXCLUDED.after_path,
    result_ar = EXCLUDED.result_ar, duration_ar = EXCLUDED.duration_ar,
    consent_confirmed = EXCLUDED.consent_confirmed, is_active = EXCLUDED.is_active,
    sort_order = EXCLUDED.sort_order, updated_at = now(), updated_by = v_admin
  RETURNING * INTO v_row;
  PERFORM public._write_audit_event(v_admin, v_admin, 'paywall_story_saved',
    jsonb_build_object('id', v_row.id, 'active', v_row.is_active, 'gender', v_row.audience_gender));
  RETURN to_jsonb(v_row);
END;
$$;
GRANT EXECUTE ON FUNCTION public.admin_save_success_story(JSONB) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_delete_success_story(p_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin UUID := public._require_admin();
BEGIN
  DELETE FROM public.paywall_success_stories WHERE id = p_id;
  PERFORM public._write_audit_event(v_admin, v_admin, 'paywall_story_deleted', jsonb_build_object('id', p_id));
END;
$$;
GRANT EXECUTE ON FUNCTION public.admin_delete_success_story(UUID) TO authenticated;

-- WhatsApp message (owner's wording 2026-12-10), only if the admin has not customised it yet.
UPDATE public.payment_method_settings
SET config = jsonb_set(config, '{message_template}', to_jsonb(
      E'مرحباً، أرغب في الاشتراك في عضوية MAAKFIT {plan}.\n\nمدة الاشتراك: {term}\nالمبلغ المستحق: {amount}\nالرقم المرجعي: {reference}\n\nأرغب في إتمام عملية الدفع.'::TEXT)),
    updated_at = now()
WHERE key = 'whatsapp'
  AND COALESCE(config->>'message_template', '') IN ('',
    E'مرحباً، أريد إتمام اشتراكي في MAAKFIT.\nالاسم: {name}\nالعضوية: {plan}\nالمدة: {term}\nالمبلغ: {amount}\nالرقم المرجعي: {reference}');

-- Private Beta (first 50 clients): PRO free for 30 days is granted from the client page, so the
-- admin override accepts 1 month too (same function, only the allowed durations change).
CREATE OR REPLACE FUNCTION public.admin_apply_membership_override(
  p_client_id UUID,
  p_tier TEXT,
  p_billing_period_months SMALLINT DEFAULT NULL,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin UUID;
  v_tier TEXT := lower(btrim(COALESCE(p_tier, '')));
  v_reason TEXT := btrim(COALESCE(p_reason, ''));
  v_current public.memberships%ROWTYPE;
  v_target public.memberships%ROWTYPE;
  v_result public.memberships%ROWTYPE;
  v_end TIMESTAMPTZ;
BEGIN
  v_admin := public._require_staff_permission('memberships.manage');

  IF p_client_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = p_client_id
  ) THEN
    RAISE EXCEPTION 'invalid_client' USING ERRCODE = '22023';
  END IF;

  IF v_tier NOT IN ('free', 'essential', 'premium', 'vip') THEN
    RAISE EXCEPTION 'invalid_membership_tier' USING ERRCODE = '22023';
  END IF;

  IF char_length(v_reason) < 5 THEN
    RAISE EXCEPTION 'reason_required' USING ERRCODE = '22023';
  END IF;

  IF v_tier <> 'free' AND COALESCE(p_billing_period_months, 0) NOT IN (1, 3, 6) THEN
    RAISE EXCEPTION 'invalid_billing_period' USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO v_current
  FROM public.memberships
  WHERE user_id = p_client_id AND is_active = true
  ORDER BY starts_at DESC
  LIMIT 1
  FOR UPDATE;

  IF FOUND AND (
    v_current.provider_subscription_id IS NOT NULL
    OR (
      v_current.provider IS NOT NULL
      AND lower(v_current.provider) NOT IN ('admin_override', 'manual', 'legacy', 'founder_review')
    )
  ) THEN
    RAISE EXCEPTION 'active_psp_subscription' USING ERRCODE = '55000';
  END IF;

  SELECT *
  INTO v_target
  FROM public.memberships
  WHERE user_id = p_client_id AND tier = v_tier
  FOR UPDATE;

  IF FOUND AND (
    v_target.provider_subscription_id IS NOT NULL
    OR v_target.provider_customer_id IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'provider_history_conflict' USING ERRCODE = '55000';
  END IF;

  v_end := CASE
    WHEN v_tier = 'free' THEN NULL
    ELSE now() + make_interval(months => p_billing_period_months)
  END;

  UPDATE public.memberships
  SET is_active = false, updated_at = now()
  WHERE user_id = p_client_id AND is_active = true;

  INSERT INTO public.memberships (
    user_id,
    tier,
    is_active,
    source,
    starts_at,
    ends_at,
    billing_period_months,
    price_amount,
    currency,
    auto_renew,
    cancel_at_period_end,
    next_renewal_at,
    paid_period_end,
    payment_succeeded_at,
    subscription_activated_at,
    premium_access_granted_at,
    provider,
    provider_customer_id,
    provider_subscription_id,
    subscription_status,
    current_period_start,
    current_period_end,
    updated_at
  )
  VALUES (
    p_client_id,
    v_tier,
    true,
    'admin_override',
    now(),
    v_end,
    CASE WHEN v_tier = 'free' THEN NULL ELSE p_billing_period_months END,
    NULL,
    'USD',
    false,
    false,
    NULL,
    v_end,
    NULL,
    NULL,
    CASE WHEN v_tier IN ('premium', 'vip') THEN now() ELSE NULL END,
    NULL,
    NULL,
    NULL,
    CASE WHEN v_tier = 'free' THEN NULL ELSE 'active'::public.subscription_status END,
    CASE WHEN v_tier = 'free' THEN NULL ELSE now() END,
    v_end,
    now()
  )
  ON CONFLICT (user_id, tier) DO UPDATE
  SET
    is_active = true,
    source = 'admin_override',
    starts_at = now(),
    ends_at = EXCLUDED.ends_at,
    billing_period_months = EXCLUDED.billing_period_months,
    price_amount = NULL,
    currency = 'USD',
    auto_renew = false,
    cancel_at_period_end = false,
    next_renewal_at = NULL,
    paid_period_end = EXCLUDED.paid_period_end,
    payment_succeeded_at = NULL,
    subscription_activated_at = NULL,
    premium_access_granted_at = EXCLUDED.premium_access_granted_at,
    provider = NULL,
    provider_customer_id = NULL,
    provider_subscription_id = NULL,
    subscription_status = EXCLUDED.subscription_status,
    current_period_start = EXCLUDED.current_period_start,
    current_period_end = EXCLUDED.current_period_end,
    suspended_at = NULL,
    suspension_reason = NULL,
    suspended_by = NULL,
    updated_at = now()
  RETURNING * INTO v_result;

  PERFORM public._write_audit_event(
    v_admin,
    p_client_id,
    'membership_admin_override',
    jsonb_build_object(
      'membership_id', v_result.id,
      'before_tier', v_current.tier,
      'after_tier', v_result.tier,
      'before_ends_at', v_current.ends_at,
      'after_ends_at', v_result.ends_at,
      'billing_period_months', v_result.billing_period_months,
      'source', 'admin_override',
      'payment_truth', 'not_psp',
      'reason', left(v_reason, 1000)
    )
  );

  RETURN jsonb_build_object(
    'ok', true,
    'client_id', p_client_id,
    'membership_id', v_result.id,
    'previous_tier', v_current.tier,
    'tier', v_result.tier,
    'ends_at', v_result.ends_at,
    'billing_period_months', v_result.billing_period_months,
    'source', v_result.source
  );
END;
$$;

-- PRO launch prices approved by the owner on 2026-12-10: 1 month $49, 3 months $95, 6 months $160.
-- A changed price is a new published version; the previous one is archived (history kept).
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN SELECT * FROM (VALUES (1, 49::NUMERIC), (3, 95::NUMERIC), (6, 160::NUMERIC)) AS v(term, amount) LOOP
    IF NOT EXISTS (
      SELECT 1 FROM public.product_prices
      WHERE plan = 'premium' AND term_months = r.term AND status = 'published' AND amount = r.amount
    ) THEN
      UPDATE public.product_prices SET status = 'archived', updated_at = now()
      WHERE plan = 'premium' AND term_months = r.term AND status = 'published';
      INSERT INTO public.product_prices (plan, term_months, currency, amount, status, version, published_at)
      SELECT 'premium', r.term, 'USD', r.amount, 'published',
        COALESCE((SELECT max(version) FROM public.product_prices WHERE plan = 'premium' AND term_months = r.term), 0) + 1,
        now();
    END IF;
  END LOOP;
END;
$$;

-- Any PRO welcome offer is above the new prices: end it so the admin list stays clear.
UPDATE public.product_promotions SET status = 'ended', updated_at = now()
WHERE plan = 'premium' AND audience = 'new_signup_48h' AND status = 'active';
