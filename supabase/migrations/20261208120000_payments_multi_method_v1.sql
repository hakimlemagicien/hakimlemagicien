-- MAAKFIT — Multi-method payments V1 (bank transfer + WhatsApp, card wallets "coming soon").
--
-- Builds on the existing payments / memberships / product_prices / audit_events foundation:
--   * payments rows become "payment requests" (reference code, method key, proof, review trail)
--   * prices are always quoted on the server (product_prices + trial month + welcome offer)
--   * an admin approval activates the membership once (idempotent) and notifies the client
--   * real payments stay OFF until the owner flips payment_settings.accepting_payments
--
-- Stripe later: add a row to payment_method_settings with kind='provider' and activate through
-- apply_provider_subscription_event (webhooks). Bank transfer and WhatsApp keep working.

-- ---------------------------------------------------------------------------
-- 1. Enum values + payments columns
-- ---------------------------------------------------------------------------
ALTER TYPE public.payment_method ADD VALUE IF NOT EXISTS 'bank_transfer';
ALTER TYPE public.payment_method ADD VALUE IF NOT EXISTS 'whatsapp';
ALTER TYPE public.payment_method ADD VALUE IF NOT EXISTS 'visa';
ALTER TYPE public.payment_method ADD VALUE IF NOT EXISTS 'mastercard';
ALTER TYPE public.payment_status ADD VALUE IF NOT EXISTS 'cancelled';

ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS reference_code TEXT,
  ADD COLUMN IF NOT EXISTS method_key TEXT,
  ADD COLUMN IF NOT EXISTS bank_account_id UUID,
  ADD COLUMN IF NOT EXISTS regular_amount NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS welcome_offer BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS submitted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS reviewed_by UUID,
  ADD COLUMN IF NOT EXISTS admin_note TEXT,
  ADD COLUMN IF NOT EXISTS activated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS client_name TEXT,
  ADD COLUMN IF NOT EXISTS client_email TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS payments_reference_code_unique_idx
  ON public.payments (reference_code) WHERE reference_code IS NOT NULL;
CREATE INDEX IF NOT EXISTS payments_status_created_idx
  ON public.payments (status, created_at DESC);
-- A payment activates at most once: admin_review_payment_request locks the row and refuses
-- any payment whose activated_at is already set.

-- PLUS (essential) trial month is a real paid term now.
ALTER TABLE public.payments DROP CONSTRAINT IF EXISTS payments_billing_period_months_chk;
ALTER TABLE public.payments
  ADD CONSTRAINT payments_billing_period_months_chk
  CHECK (billing_period_months IS NULL OR billing_period_months IN (1, 3, 6));

-- Clients never write payments directly any more: every write goes through the RPCs below,
-- so amounts always come from the server.
DROP POLICY IF EXISTS "pay_insert_own" ON public.payments;
DROP POLICY IF EXISTS "payments_own_insert" ON public.payments;
DROP POLICY IF EXISTS "pay_update_own_pending" ON public.payments;
DROP POLICY IF EXISTS "payments_own_update_pending" ON public.payments;
REVOKE INSERT, UPDATE, DELETE ON public.payments FROM authenticated;

-- ---------------------------------------------------------------------------
-- 2. Settings tables (admin-managed, no code change needed)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payment_settings (
  singleton BOOLEAN PRIMARY KEY DEFAULT true CHECK (singleton),
  accepting_payments BOOLEAN NOT NULL DEFAULT false,
  coming_soon_note TEXT NOT NULL DEFAULT 'قريباً، ستتمكن من إتمام اشتراكك بسهولة وأمان باستخدام البطاقات البنكية وApple Pay وGoogle Pay.',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by UUID
);
INSERT INTO public.payment_settings (singleton) VALUES (true) ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS public.payment_method_settings (
  key TEXT PRIMARY KEY CHECK (key ~ '^[a-z][a-z0-9_]{1,39}$'),
  kind TEXT NOT NULL CHECK (kind IN ('manual', 'provider')),
  label_ar TEXT NOT NULL,
  description_ar TEXT,
  status TEXT NOT NULL DEFAULT 'unavailable' CHECK (status IN ('available', 'coming_soon', 'unavailable')),
  enabled BOOLEAN NOT NULL DEFAULT true,
  sort_order INT NOT NULL DEFAULT 100,
  instructions_ar TEXT,
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by UUID
);

INSERT INTO public.payment_method_settings (key, kind, label_ar, description_ar, status, sort_order, instructions_ar, config)
VALUES
  ('bank_transfer', 'manual', 'تحويل بنكي مباشر', 'حوّل المبلغ إلى حسابنا البنكي وارفع إثبات التحويل.', 'available', 10,
   'اكتب الرقم المرجعي في خانة الملاحظات أو سبب التحويل، ثم ارفع صورة إثبات التحويل. نراجع الطلب ونفعّل عضويتك بعد تأكيد وصول المبلغ.',
   '{}'::jsonb),
  ('whatsapp', 'manual', 'الدفع عبر واتساب', 'تواصل مع فريقنا وأكمل الدفع يدوياً.', 'available', 20,
   'سنرسل لك طريقة الدفع المناسبة على واتساب. بعد تأكيد وصول المبلغ نفعّل عضويتك مباشرة.',
   jsonb_build_object(
     'phone', '',
     'message_template', E'مرحباً، أريد إتمام اشتراكي في MAAKFIT.\nالاسم: {name}\nالعضوية: {plan}\nالمدة: {term}\nالمبلغ: {amount}\nالرقم المرجعي: {reference}'
   )),
  ('visa', 'provider', 'Visa', NULL, 'coming_soon', 30, NULL, '{}'::jsonb),
  ('mastercard', 'provider', 'Mastercard', NULL, 'coming_soon', 40, NULL, '{}'::jsonb),
  ('apple_pay', 'provider', 'Apple Pay', NULL, 'coming_soon', 50, NULL, '{}'::jsonb),
  ('google_pay', 'provider', 'Google Pay', NULL, 'coming_soon', 60, NULL, '{}'::jsonb)
ON CONFLICT (key) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.payment_bank_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  country TEXT NOT NULL,
  currency TEXT NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  beneficiary_name TEXT NOT NULL,
  bank_name TEXT NOT NULL,
  account_number TEXT,
  iban TEXT,
  swift TEXT,
  instructions_ar TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  sort_order INT NOT NULL DEFAULT 100,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by UUID
);

ALTER TABLE public.payments
  DROP CONSTRAINT IF EXISTS payments_bank_account_id_fkey;
ALTER TABLE public.payments
  ADD CONSTRAINT payments_bank_account_id_fkey
  FOREIGN KEY (bank_account_id) REFERENCES public.payment_bank_accounts(id) ON DELETE SET NULL;

-- All reads/writes go through SECURITY DEFINER RPCs.
ALTER TABLE public.payment_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_method_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_bank_accounts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payment_settings, public.payment_method_settings, public.payment_bank_accounts FROM anon, authenticated;
GRANT ALL ON public.payment_settings, public.payment_method_settings, public.payment_bank_accounts TO service_role;

-- ---------------------------------------------------------------------------
-- 3. Server-side price quote
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._manual_payment_quote(p_user UUID, p_tier TEXT, p_term INT)
RETURNS TABLE (amount NUMERIC, regular_amount NUMERIC, welcome_offer BOOLEAN)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_regular NUMERIC;
  v_offer NUMERIC;
  v_created TIMESTAMPTZ;
  v_current_tier TEXT;
BEGIN
  IF p_tier NOT IN ('essential', 'premium', 'vip') THEN
    RAISE EXCEPTION 'invalid_membership_tier' USING ERRCODE = '22023';
  END IF;
  IF NOT (p_term IN (3, 6) OR (p_term = 1 AND p_tier = 'essential')) THEN
    RAISE EXCEPTION 'invalid_billing_period' USING ERRCODE = '22023';
  END IF;

  IF p_term = 1 THEN
    v_regular := 39;  -- TRIAL_MONTH (PLUS only)
  ELSE
    SELECT pp.amount INTO v_regular
    FROM public.product_prices pp
    WHERE pp.plan = p_tier AND pp.term_months = p_term AND pp.status = 'published'
    ORDER BY pp.version DESC
    LIMIT 1;
  END IF;

  IF v_regular IS NULL OR v_regular <= 0 THEN
    RAISE EXCEPTION 'price_not_configured' USING ERRCODE = '55000';
  END IF;

  -- Welcome offer: free account, within 48h of signup, PLUS/PRO 3/6 months (mirrors pricing-presentation.ts).
  SELECT pr.created_at INTO v_created FROM public.profiles pr WHERE pr.id = p_user;
  SELECT m.tier INTO v_current_tier FROM public._resolve_active_membership(p_user) m;
  IF COALESCE(v_current_tier, 'free') = 'free'
     AND v_created IS NOT NULL AND v_created > now() - interval '48 hours'
     AND p_term IN (3, 6) THEN
    v_offer := CASE
      WHEN p_tier = 'essential' AND p_term = 3 THEN 69
      WHEN p_tier = 'essential' AND p_term = 6 THEN 119
      WHEN p_tier = 'premium' AND p_term = 3 THEN 117
      WHEN p_tier = 'premium' AND p_term = 6 THEN 199
      ELSE NULL
    END;
  END IF;

  RETURN QUERY SELECT COALESCE(v_offer, v_regular), v_regular, v_offer IS NOT NULL;
END;
$$;
REVOKE ALL ON FUNCTION public._manual_payment_quote(UUID, TEXT, INT) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public._tier_rank(p_tier TEXT)
RETURNS INT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE lower(COALESCE(p_tier, 'free'))
    WHEN 'essential' THEN 1 WHEN 'premium' THEN 2 WHEN 'vip' THEN 3 ELSE 0 END;
$$;

-- ---------------------------------------------------------------------------
-- 4. Membership expiry (paid membership past ends_at -> back to FREE)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._expire_membership_if_due(p_user UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_m public.memberships%ROWTYPE;
BEGIN
  SELECT * INTO v_m FROM public.memberships
  WHERE user_id = p_user AND is_active = true
  ORDER BY starts_at DESC LIMIT 1
  FOR UPDATE;

  IF NOT FOUND OR v_m.tier = 'free' OR v_m.ends_at IS NULL OR v_m.ends_at > now()
     OR v_m.provider_subscription_id IS NOT NULL THEN
    RETURN false;
  END IF;

  UPDATE public.memberships
  SET is_active = false, subscription_status = 'expired', updated_at = now()
  WHERE id = v_m.id;

  INSERT INTO public.memberships (user_id, tier, is_active, source, starts_at, currency)
  VALUES (p_user, 'free', true, 'expired_downgrade', now(), 'USD')
  ON CONFLICT (user_id, tier) DO UPDATE
  SET is_active = true, source = 'expired_downgrade', starts_at = now(), ends_at = NULL, updated_at = now();

  PERFORM public._write_audit_event(NULL, p_user, 'membership_expired',
    jsonb_build_object('membership_id', v_m.id, 'tier', v_m.tier, 'ends_at', v_m.ends_at));
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public._expire_membership_if_due(UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_expire_due_memberships()
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count INT := 0;
  r RECORD;
BEGIN
  PERFORM public._require_staff_permission('legacy_payments.manage');
  FOR r IN
    SELECT DISTINCT user_id FROM public.memberships
    WHERE is_active AND tier <> 'free' AND ends_at IS NOT NULL AND ends_at <= now()
      AND provider_subscription_id IS NULL
  LOOP
    IF public._expire_membership_if_due(r.user_id) THEN v_count := v_count + 1; END IF;
  END LOOP;
  RETURN v_count;
END;
$$;
GRANT EXECUTE ON FUNCTION public.admin_expire_due_memberships() TO authenticated;

-- ---------------------------------------------------------------------------
-- 5. Client RPCs
-- ---------------------------------------------------------------------------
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
    'currency', p.currency,
    'welcome_offer', p.welcome_offer,
    'method_key', p.method_key,
    'status', p.status::text,
    -- Compare as text: the 'cancelled' enum value is added in this same migration.
    'display_status', CASE
      WHEN p.status::text = 'pending' THEN 'awaiting_payment'
      WHEN p.status::text = 'submitted' THEN 'under_review'
      WHEN p.status::text IN ('approved', 'confirmed') AND p.activated_at IS NOT NULL THEN 'activated'
      WHEN p.status::text IN ('approved', 'confirmed') THEN 'confirmed'
      ELSE p.status::text
    END,
    'has_proof', p.proof_url IS NOT NULL,
    'bank_account_id', p.bank_account_id,
    'admin_note', CASE WHEN p.status::text IN ('rejected', 'refunded', 'cancelled') THEN p.admin_note ELSE NULL END,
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

-- Everything the client checkout needs, in one call.
CREATE OR REPLACE FUNCTION public.get_payment_checkout_config()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user UUID := auth.uid();
  v_settings public.payment_settings%ROWTYPE;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_settings FROM public.payment_settings WHERE singleton;

  RETURN jsonb_build_object(
    'accepting_payments', COALESCE(v_settings.accepting_payments, false),
    'coming_soon_note', v_settings.coming_soon_note,
    'methods', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'key', m.key, 'kind', m.kind, 'label_ar', m.label_ar, 'description_ar', m.description_ar,
        'status', m.status, 'sort_order', m.sort_order, 'instructions_ar', m.instructions_ar,
        'whatsapp_phone', CASE WHEN m.key = 'whatsapp' THEN m.config->>'phone' END,
        'whatsapp_template', CASE WHEN m.key = 'whatsapp' THEN m.config->>'message_template' END
      ) ORDER BY m.sort_order, m.key)
      FROM public.payment_method_settings m
      WHERE m.enabled AND m.status <> 'unavailable'
    ), '[]'::jsonb),
    -- Bank details are only shown once payments are accepted.
    'bank_accounts', CASE WHEN COALESCE(v_settings.accepting_payments, false) THEN COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', b.id, 'country', b.country, 'currency', b.currency,
        'beneficiary_name', b.beneficiary_name, 'bank_name', b.bank_name,
        'account_number', b.account_number, 'iban', b.iban, 'swift', b.swift,
        'instructions_ar', b.instructions_ar
      ) ORDER BY b.sort_order, b.created_at)
      FROM public.payment_bank_accounts b WHERE b.is_active
    ), '[]'::jsonb) ELSE '[]'::jsonb END
  );
END;
$$;
GRANT EXECUTE ON FUNCTION public.get_payment_checkout_config() TO authenticated;

CREATE OR REPLACE FUNCTION public.get_payment_quote(p_tier TEXT, p_term_months INT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user UUID := auth.uid();
  q RECORD;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  SELECT * INTO q FROM public._manual_payment_quote(v_user, lower(btrim(p_tier)), p_term_months);
  RETURN jsonb_build_object('tier', lower(btrim(p_tier)), 'term_months', p_term_months,
    'amount', q.amount, 'regular_amount', q.regular_amount, 'welcome_offer', q.welcome_offer, 'currency', 'USD');
END;
$$;
GRANT EXECUTE ON FUNCTION public.get_payment_quote(TEXT, INT) TO authenticated;

CREATE OR REPLACE FUNCTION public.create_payment_request(
  p_tier TEXT,
  p_term_months INT,
  p_method_key TEXT,
  p_bank_account_id UUID DEFAULT NULL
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
  v_ref TEXT;
  v_profile RECORD;
  q RECORD;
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

  -- No downgrade through payments while a paid plan is still running.
  SELECT * INTO v_current FROM public._resolve_active_membership(v_user);
  IF v_current.id IS NOT NULL AND v_current.tier <> 'free'
     AND (v_current.ends_at IS NULL OR v_current.ends_at > now())
     AND public._tier_rank(v_tier) < public._tier_rank(v_current.tier) THEN
    RAISE EXCEPTION 'downgrade_not_supported' USING ERRCODE = '55000';
  END IF;

  SELECT * INTO q FROM public._manual_payment_quote(v_user, v_tier, p_term_months);

  -- Serialize per user so two taps never create two open requests.
  PERFORM pg_advisory_xact_lock(hashtext('payment_request:' || v_user::text));

  SELECT * INTO v_existing FROM public.payments
  WHERE user_id = v_user AND reference_code IS NOT NULL AND status IN ('pending', 'submitted')
  ORDER BY created_at DESC LIMIT 1;

  IF FOUND THEN
    IF v_existing.status = 'submitted' THEN
      RAISE EXCEPTION 'request_under_review' USING ERRCODE = '55000';
    END IF;
    -- Same choice: reuse the open request (idempotent tap).
    IF v_existing.tier = v_tier AND v_existing.billing_period_months = p_term_months
       AND v_existing.method_key = v_method AND v_existing.amount = q.amount
       AND v_existing.bank_account_id IS NOT DISTINCT FROM (CASE WHEN v_method = 'bank_transfer' THEN p_bank_account_id END) THEN
      RETURN public._payment_request_json(v_existing);
    END IF;
    -- Different choice: the old unpaid request is replaced.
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
    reference_code, method_key, bank_account_id, welcome_offer, client_name, client_email
  ) VALUES (
    v_user, q.amount, q.regular_amount, 'USD',
    (CASE WHEN v_method = 'bank_transfer' THEN 'bank_transfer' ELSE 'whatsapp' END)::public.payment_method,
    'pending', 'manual', v_tier, p_term_months,
    v_ref, v_method, CASE WHEN v_method = 'bank_transfer' THEN p_bank_account_id END, q.welcome_offer,
    v_profile.full_name, v_profile.email
  ) RETURNING * INTO v_row;

  PERFORM public._write_audit_event(v_user, v_user, 'payment_request_created',
    jsonb_build_object('payment_id', v_row.id, 'reference', v_ref, 'tier', v_tier,
      'term_months', p_term_months, 'amount', q.amount, 'method', v_method));

  RETURN public._payment_request_json(v_row);
END;
$$;
GRANT EXECUTE ON FUNCTION public.create_payment_request(TEXT, INT, TEXT, UUID) TO authenticated;

-- Bank transfer: attach the proof. WhatsApp: confirm the conversation was started.
CREATE OR REPLACE FUNCTION public.submit_payment_request(p_payment_id UUID, p_proof_path TEXT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user UUID := auth.uid();
  v_row public.payments%ROWTYPE;
  v_path TEXT := NULLIF(btrim(COALESCE(p_proof_path, '')), '');
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;

  SELECT * INTO v_row FROM public.payments
  WHERE id = p_payment_id AND user_id = v_user AND reference_code IS NOT NULL
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'payment_not_found' USING ERRCODE = 'P0002'; END IF;

  IF v_row.status NOT IN ('pending', 'submitted') THEN
    RAISE EXCEPTION 'payment_not_open' USING ERRCODE = '55000';
  END IF;

  IF v_row.method_key = 'bank_transfer' THEN
    IF v_path IS NULL THEN RAISE EXCEPTION 'proof_required' USING ERRCODE = '22023'; END IF;
    -- Proofs live under the owner's folder: <uid>/payments/<payment id>/...
    IF split_part(v_path, '/', 1) <> v_user::text
       OR split_part(v_path, '/', 3) <> v_row.id::text
       OR v_path LIKE '%..%' THEN
      RAISE EXCEPTION 'invalid_proof_path' USING ERRCODE = '22023';
    END IF;
  END IF;

  UPDATE public.payments
  SET status = 'submitted',
      proof_url = COALESCE(v_path, proof_url),
      submitted_at = COALESCE(submitted_at, now()),
      updated_at = now()
  WHERE id = v_row.id
  RETURNING * INTO v_row;

  -- Admin inbox notification (also drives the sound/visual alert).
  INSERT INTO public.product_notifications (audience_type, severity, category, title, body, entity_type, entity_id, deep_link, status, published_at)
  VALUES ('admin', 'important', 'payment_request',
    'طلب دفع جديد ' || v_row.reference_code,
    COALESCE(v_row.client_name, v_row.client_email, 'عميل') || ' — ' || upper(COALESCE(v_row.tier, '')) || ' · '
      || v_row.billing_period_months || ' شهر · $' || v_row.amount,
    'payment', v_row.id::text, '/admin/payments?section=requests', 'published', now());

  PERFORM public._write_audit_event(v_user, v_user, 'payment_request_submitted',
    jsonb_build_object('payment_id', v_row.id, 'reference', v_row.reference_code, 'has_proof', v_row.proof_url IS NOT NULL));

  RETURN public._payment_request_json(v_row);
END;
$$;
GRANT EXECUTE ON FUNCTION public.submit_payment_request(UUID, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.cancel_my_payment_request(p_payment_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user UUID := auth.uid();
  v_row public.payments%ROWTYPE;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_row FROM public.payments
  WHERE id = p_payment_id AND user_id = v_user AND reference_code IS NOT NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'payment_not_found' USING ERRCODE = 'P0002'; END IF;
  IF v_row.status NOT IN ('pending', 'submitted') THEN
    RAISE EXCEPTION 'payment_not_open' USING ERRCODE = '55000';
  END IF;
  UPDATE public.payments SET status = 'cancelled', cancelled_at = now(), updated_at = now()
  WHERE id = v_row.id RETURNING * INTO v_row;
  PERFORM public._write_audit_event(v_user, v_user, 'payment_request_cancelled_by_client',
    jsonb_build_object('payment_id', v_row.id, 'reference', v_row.reference_code));
  RETURN public._payment_request_json(v_row);
END;
$$;
GRANT EXECUTE ON FUNCTION public.cancel_my_payment_request(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_my_payment_requests(p_limit INT DEFAULT 30)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user UUID := auth.uid();
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  PERFORM public._expire_membership_if_due(v_user);
  RETURN COALESCE((
    SELECT jsonb_agg(public._payment_request_json(p) ORDER BY p.created_at DESC)
    FROM public.payments p
    WHERE p.id IN (
      SELECT p0.id FROM public.payments p0
      WHERE p0.user_id = v_user AND p0.reference_code IS NOT NULL
      ORDER BY p0.created_at DESC
      LIMIT LEAST(GREATEST(COALESCE(p_limit, 30), 1), 100)
    )
  ), '[]'::jsonb);
END;
$$;
GRANT EXECUTE ON FUNCTION public.get_my_payment_requests(INT) TO authenticated;

-- ---------------------------------------------------------------------------
-- 6. Activation (shared by manual approval; Stripe webhooks keep apply_provider_subscription_event)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._activate_membership_from_payment(p_payment public.payments, p_actor UUID)
RETURNS public.memberships
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_current public.memberships%ROWTYPE;
  v_target public.memberships%ROWTYPE;
  v_result public.memberships%ROWTYPE;
  v_start TIMESTAMPTZ := now();
  v_end TIMESTAMPTZ;
  v_term INT := p_payment.billing_period_months;
  v_tier TEXT := p_payment.tier;
BEGIN
  IF v_tier NOT IN ('essential', 'premium', 'vip') OR v_term NOT IN (1, 3, 6) THEN
    RAISE EXCEPTION 'invalid_payment_plan' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_current FROM public.memberships
  WHERE user_id = p_payment.user_id AND is_active = true
  ORDER BY starts_at DESC LIMIT 1
  FOR UPDATE;

  IF FOUND AND v_current.provider_subscription_id IS NOT NULL THEN
    RAISE EXCEPTION 'active_psp_subscription' USING ERRCODE = '55000';
  END IF;

  -- Renewal of the same tier while it is still running: extend from the current end date.
  IF FOUND AND v_current.tier = v_tier AND v_current.ends_at IS NOT NULL AND v_current.ends_at > now() THEN
    v_start := v_current.starts_at;
    v_end := v_current.ends_at + make_interval(months => v_term);
  ELSE
    v_end := now() + make_interval(months => v_term);
  END IF;

  SELECT * INTO v_target FROM public.memberships
  WHERE user_id = p_payment.user_id AND tier = v_tier FOR UPDATE;
  IF FOUND AND v_target.provider_subscription_id IS NOT NULL THEN
    RAISE EXCEPTION 'provider_history_conflict' USING ERRCODE = '55000';
  END IF;

  UPDATE public.memberships SET is_active = false, updated_at = now()
  WHERE user_id = p_payment.user_id AND is_active = true AND tier <> v_tier;

  INSERT INTO public.memberships (
    user_id, tier, is_active, source, starts_at, ends_at, billing_period_months, price_amount, currency,
    auto_renew, cancel_at_period_end, next_renewal_at, paid_period_end, payment_succeeded_at,
    subscription_activated_at, premium_access_granted_at, provider, subscription_status,
    current_period_start, current_period_end, updated_at
  ) VALUES (
    p_payment.user_id, v_tier, true, 'manual_payment', v_start, v_end, v_term, p_payment.amount, p_payment.currency,
    false, false, NULL, v_end, now(),
    now(), CASE WHEN v_tier IN ('premium', 'vip') THEN now() END, 'manual', 'active',
    v_start, v_end, now()
  )
  ON CONFLICT (user_id, tier) DO UPDATE SET
    is_active = true,
    source = 'manual_payment',
    starts_at = EXCLUDED.starts_at,
    ends_at = EXCLUDED.ends_at,
    billing_period_months = EXCLUDED.billing_period_months,
    price_amount = EXCLUDED.price_amount,
    currency = EXCLUDED.currency,
    auto_renew = false,
    cancel_at_period_end = false,
    next_renewal_at = NULL,
    paid_period_end = EXCLUDED.paid_period_end,
    payment_succeeded_at = now(),
    subscription_activated_at = now(),
    premium_access_granted_at = COALESCE(public.memberships.premium_access_granted_at, EXCLUDED.premium_access_granted_at),
    provider = 'manual',
    provider_customer_id = NULL,
    subscription_status = 'active',
    current_period_start = EXCLUDED.current_period_start,
    current_period_end = EXCLUDED.current_period_end,
    suspended_at = NULL,
    suspension_reason = NULL,
    suspended_by = NULL,
    updated_at = now()
  RETURNING * INTO v_result;

  PERFORM public._write_audit_event(p_actor, p_payment.user_id, 'membership_activated_from_payment',
    jsonb_build_object('payment_id', p_payment.id, 'reference', p_payment.reference_code,
      'membership_id', v_result.id, 'before_tier', v_current.tier, 'after_tier', v_result.tier,
      'before_ends_at', v_current.ends_at, 'starts_at', v_result.starts_at, 'ends_at', v_result.ends_at,
      'renewal', v_current.tier = v_tier));

  RETURN v_result;
END;
$$;
REVOKE ALL ON FUNCTION public._activate_membership_from_payment(public.payments, UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public._notify_client_payment(p_user UUID, p_title TEXT, p_body TEXT, p_severity TEXT DEFAULT 'important')
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  INSERT INTO public.product_notifications (audience_type, audience_value, severity, category, title, body, entity_type, deep_link, status, published_at)
  VALUES ('client', p_user::text, p_severity, 'billing', p_title, p_body, 'payment', '/app/billing', 'published', now());
$$;
REVOKE ALL ON FUNCTION public._notify_client_payment(UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 7. Admin RPCs — requests
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_list_payment_requests(p_filters JSONB DEFAULT '{}'::jsonb)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_status TEXT := NULLIF(p_filters->>'status', '');
  v_method TEXT := NULLIF(p_filters->>'method', '');
  v_search TEXT := NULLIF(lower(btrim(COALESCE(p_filters->>'search', ''))), '');
  v_from TIMESTAMPTZ := NULLIF(p_filters->>'from', '')::timestamptz;
  v_to TIMESTAMPTZ := NULLIF(p_filters->>'to', '')::timestamptz;
  v_limit INT := LEAST(GREATEST(COALESCE(NULLIF(p_filters->>'limit', '')::int, 100), 1), 300);
BEGIN
  PERFORM public._require_staff_permission('payments.read');

  RETURN jsonb_build_object(
    'stats', (
      SELECT jsonb_build_object(
        'total_revenue', COALESCE(sum(p.amount) FILTER (WHERE p.status IN ('approved', 'confirmed')), 0),
        'refunded_total', COALESCE(sum(p.amount) FILTER (WHERE p.status = 'refunded'), 0),
        'new_count', count(*) FILTER (WHERE p.status = 'pending'),
        'review_count', count(*) FILTER (WHERE p.status = 'submitted'),
        'confirmed_count', count(*) FILTER (WHERE p.status IN ('approved', 'confirmed')),
        'rejected_count', count(*) FILTER (WHERE p.status = 'rejected'),
        'cancelled_count', count(*) FILTER (WHERE p.status = 'cancelled'),
        'refunded_count', count(*) FILTER (WHERE p.status = 'refunded'),
        'month_revenue', COALESCE(sum(p.amount) FILTER (WHERE p.status IN ('approved', 'confirmed') AND p.paid_at >= date_trunc('month', now())), 0)
      )
      FROM public.payments p WHERE p.reference_code IS NOT NULL
    ),
    'revenue_by_month', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('month', m.month, 'amount', m.amount, 'count', m.cnt) ORDER BY m.month DESC)
      FROM (
        SELECT to_char(date_trunc('month', p.paid_at), 'YYYY-MM') AS month, sum(p.amount) AS amount, count(*) AS cnt
        FROM public.payments p
        WHERE p.reference_code IS NOT NULL AND p.status IN ('approved', 'confirmed') AND p.paid_at IS NOT NULL
        GROUP BY 1 ORDER BY 1 DESC LIMIT 12
      ) m
    ), '[]'::jsonb),
    'items', COALESCE((
      SELECT jsonb_agg(public._payment_request_json(p) || jsonb_build_object(
          'user_id', p.user_id,
          'client_name', COALESCE(pr.full_name, p.client_name),
          'client_email', COALESCE(pr.email, p.client_email),
          'client_phone', pr.phone,
          'client_country', pr.country,
          'proof_path', p.proof_url,
          'admin_note', p.admin_note,
          'reviewed_by', p.reviewed_by,
          'bank_name', b.bank_name,
          'bank_currency', b.currency
        ) ORDER BY p.created_at DESC)
      FROM public.payments p
      LEFT JOIN public.profiles pr ON pr.id = p.user_id
      LEFT JOIN public.payment_bank_accounts b ON b.id = p.bank_account_id
      WHERE p.id IN (
        SELECT p0.id FROM public.payments p0
        WHERE p0.reference_code IS NOT NULL
          AND (v_status IS NULL OR p0.status::text = v_status
               OR (v_status = 'approved' AND p0.status::text = 'confirmed'))
          AND (v_method IS NULL OR p0.method_key = v_method)
          AND (v_from IS NULL OR p0.created_at >= v_from)
          AND (v_to IS NULL OR p0.created_at < v_to + interval '1 day')
          AND (v_search IS NULL
               OR lower(p0.reference_code) LIKE '%' || v_search || '%'
               OR lower(COALESCE(p0.client_name, '')) LIKE '%' || v_search || '%'
               OR lower(COALESCE(p0.client_email, '')) LIKE '%' || v_search || '%')
        ORDER BY p0.created_at DESC
        LIMIT v_limit
      )
    ), '[]'::jsonb)
  );
END;
$$;
GRANT EXECUTE ON FUNCTION public.admin_list_payment_requests(JSONB) TO authenticated;

-- Lightweight poll for the admin sound/visual alert.
CREATE OR REPLACE FUNCTION public.admin_payment_requests_pulse()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public._require_staff_permission('payments.read');
  RETURN (
    SELECT jsonb_build_object(
      'review_count', count(*) FILTER (WHERE status = 'submitted'),
      'new_count', count(*) FILTER (WHERE status = 'pending'),
      'latest_submitted_at', max(submitted_at),
      'latest_reference', (SELECT reference_code FROM public.payments
                           WHERE reference_code IS NOT NULL AND status = 'submitted'
                           ORDER BY submitted_at DESC NULLS LAST LIMIT 1)
    )
    FROM public.payments WHERE reference_code IS NOT NULL AND status IN ('pending', 'submitted')
  );
END;
$$;
GRANT EXECUTE ON FUNCTION public.admin_payment_requests_pulse() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_review_payment_request(p_payment_id UUID, p_decision TEXT, p_note TEXT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin UUID;
  v_row public.payments%ROWTYPE;
  v_membership public.memberships%ROWTYPE;
  v_note TEXT := NULLIF(btrim(COALESCE(p_note, '')), '');
  v_decision TEXT := lower(btrim(COALESCE(p_decision, '')));
  v_plan_name TEXT;
BEGIN
  v_admin := public._require_staff_permission('legacy_payments.manage');

  SELECT * INTO v_row FROM public.payments
  WHERE id = p_payment_id AND reference_code IS NOT NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'payment_not_found' USING ERRCODE = 'P0002'; END IF;

  IF v_row.activated_at IS NOT NULL OR v_row.status IN ('approved', 'confirmed') THEN
    RAISE EXCEPTION 'payment_already_activated' USING ERRCODE = '55000';
  END IF;
  IF v_row.status NOT IN ('pending', 'submitted') THEN
    RAISE EXCEPTION 'payment_not_open' USING ERRCODE = '55000';
  END IF;

  v_plan_name := CASE v_row.tier WHEN 'essential' THEN 'PLUS' WHEN 'premium' THEN 'PRO' ELSE upper(v_row.tier) END;

  IF v_decision = 'approve' THEN
    v_membership := public._activate_membership_from_payment(v_row, v_admin);
    UPDATE public.payments
    SET status = 'approved', paid_at = now(), reviewed_at = now(), reviewed_by = v_admin,
        admin_note = v_note, activated_at = now(), membership_id = v_membership.id, updated_at = now()
    WHERE id = v_row.id RETURNING * INTO v_row;

    PERFORM public._notify_client_payment(v_row.user_id,
      'تم تفعيل عضويتك ' || v_plan_name,
      'تم تأكيد دفعتك (' || v_row.reference_code || ') وتفعيل عضوية ' || v_plan_name
        || ' حتى ' || to_char(v_membership.ends_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') || '. جميع مزايا عضويتك متاحة الآن.');
  ELSIF v_decision = 'reject' THEN
    IF v_note IS NULL OR char_length(v_note) < 3 THEN
      RAISE EXCEPTION 'reason_required' USING ERRCODE = '22023';
    END IF;
    UPDATE public.payments
    SET status = 'rejected', reviewed_at = now(), reviewed_by = v_admin, admin_note = v_note, updated_at = now()
    WHERE id = v_row.id RETURNING * INTO v_row;

    PERFORM public._notify_client_payment(v_row.user_id,
      'لم يتم قبول طلب الدفع ' || v_row.reference_code,
      'السبب: ' || v_note || '. يمكنك إنشاء طلب جديد أو التواصل معنا.');
  ELSE
    RAISE EXCEPTION 'invalid_decision' USING ERRCODE = '22023';
  END IF;

  UPDATE public.product_notifications
  SET status = 'archived', updated_at = now()
  WHERE audience_type = 'admin' AND category = 'payment_request' AND entity_id = v_row.id::text AND status = 'published';

  PERFORM public._write_audit_event(v_admin, v_row.user_id,
    CASE v_decision WHEN 'approve' THEN 'payment_request_approved' ELSE 'payment_request_rejected' END,
    jsonb_build_object('payment_id', v_row.id, 'reference', v_row.reference_code, 'amount', v_row.amount,
      'tier', v_row.tier, 'term_months', v_row.billing_period_months, 'note', left(COALESCE(v_note, ''), 1000)));

  RETURN public._payment_request_json(v_row) || jsonb_build_object('membership_ends_at', v_membership.ends_at);
END;
$$;
GRANT EXECUTE ON FUNCTION public.admin_review_payment_request(UUID, TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_cancel_payment_request(p_payment_id UUID, p_note TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin UUID;
  v_row public.payments%ROWTYPE;
  v_note TEXT := NULLIF(btrim(COALESCE(p_note, '')), '');
BEGIN
  v_admin := public._require_staff_permission('legacy_payments.manage');
  IF v_note IS NULL OR char_length(v_note) < 3 THEN RAISE EXCEPTION 'reason_required' USING ERRCODE = '22023'; END IF;
  SELECT * INTO v_row FROM public.payments WHERE id = p_payment_id AND reference_code IS NOT NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'payment_not_found' USING ERRCODE = 'P0002'; END IF;
  IF v_row.status NOT IN ('pending', 'submitted') THEN RAISE EXCEPTION 'payment_not_open' USING ERRCODE = '55000'; END IF;
  UPDATE public.payments
  SET status = 'cancelled', cancelled_at = now(), reviewed_by = v_admin, reviewed_at = now(), admin_note = v_note, updated_at = now()
  WHERE id = v_row.id RETURNING * INTO v_row;
  UPDATE public.product_notifications SET status = 'archived', updated_at = now()
  WHERE audience_type = 'admin' AND category = 'payment_request' AND entity_id = v_row.id::text AND status = 'published';
  PERFORM public._notify_client_payment(v_row.user_id, 'تم إلغاء طلب الدفع ' || v_row.reference_code, 'السبب: ' || v_note, 'info');
  PERFORM public._write_audit_event(v_admin, v_row.user_id, 'payment_request_cancelled_by_admin',
    jsonb_build_object('payment_id', v_row.id, 'reference', v_row.reference_code, 'note', left(v_note, 1000)));
  RETURN public._payment_request_json(v_row);
END;
$$;
GRANT EXECUTE ON FUNCTION public.admin_cancel_payment_request(UUID, TEXT) TO authenticated;

-- Refund an activated payment; optionally end the membership it paid for.
CREATE OR REPLACE FUNCTION public.admin_refund_payment(p_payment_id UUID, p_note TEXT, p_revoke_membership BOOLEAN DEFAULT true)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin UUID;
  v_row public.payments%ROWTYPE;
  v_note TEXT := NULLIF(btrim(COALESCE(p_note, '')), '');
  v_revoked BOOLEAN := false;
BEGIN
  v_admin := public._require_staff_permission('legacy_payments.manage');
  IF v_note IS NULL OR char_length(v_note) < 3 THEN RAISE EXCEPTION 'reason_required' USING ERRCODE = '22023'; END IF;
  SELECT * INTO v_row FROM public.payments WHERE id = p_payment_id AND reference_code IS NOT NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'payment_not_found' USING ERRCODE = 'P0002'; END IF;
  IF v_row.status NOT IN ('approved', 'confirmed') THEN RAISE EXCEPTION 'payment_not_refundable' USING ERRCODE = '55000'; END IF;

  UPDATE public.payments
  SET status = 'refunded', refunded_at = now(), admin_note = v_note, reviewed_by = v_admin, updated_at = now()
  WHERE id = v_row.id RETURNING * INTO v_row;

  IF COALESCE(p_revoke_membership, true) AND v_row.membership_id IS NOT NULL THEN
    UPDATE public.memberships
    SET is_active = false, subscription_status = 'refunded', ends_at = now(), paid_period_end = now(), updated_at = now()
    WHERE id = v_row.membership_id AND is_active;
    IF FOUND THEN
      v_revoked := true;
      INSERT INTO public.memberships (user_id, tier, is_active, source, starts_at, currency)
      VALUES (v_row.user_id, 'free', true, 'refund_downgrade', now(), 'USD')
      ON CONFLICT (user_id, tier) DO UPDATE
      SET is_active = true, source = 'refund_downgrade', starts_at = now(), ends_at = NULL, updated_at = now();
    END IF;
  END IF;

  PERFORM public._notify_client_payment(v_row.user_id, 'تم استرداد دفعتك ' || v_row.reference_code,
    'تم تسجيل استرداد مبلغ $' || v_row.amount || '. ' || v_note, 'info');
  PERFORM public._write_audit_event(v_admin, v_row.user_id, 'payment_refunded',
    jsonb_build_object('payment_id', v_row.id, 'reference', v_row.reference_code, 'amount', v_row.amount,
      'membership_revoked', v_revoked, 'note', left(v_note, 1000)));
  RETURN public._payment_request_json(v_row) || jsonb_build_object('membership_revoked', v_revoked);
END;
$$;
GRANT EXECUTE ON FUNCTION public.admin_refund_payment(UUID, TEXT, BOOLEAN) TO authenticated;

-- ---------------------------------------------------------------------------
-- 8. Admin RPCs — settings (super admin only: 'payments.settings' is not granted to other roles)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_get_payment_settings()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public._require_staff_permission('payments.read');
  RETURN jsonb_build_object(
    'settings', (SELECT to_jsonb(s) FROM public.payment_settings s WHERE singleton),
    'methods', COALESCE((SELECT jsonb_agg(to_jsonb(m) ORDER BY m.sort_order, m.key) FROM public.payment_method_settings m), '[]'::jsonb),
    'bank_accounts', COALESCE((SELECT jsonb_agg(to_jsonb(b) ORDER BY b.sort_order, b.created_at) FROM public.payment_bank_accounts b), '[]'::jsonb),
    'can_edit', public.staff_has_permission(auth.uid(), 'payments.settings')
  );
END;
$$;
GRANT EXECUTE ON FUNCTION public.admin_get_payment_settings() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_save_payment_settings(p_payload JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin UUID := public._require_staff_permission('payments.settings');
  v_before public.payment_settings%ROWTYPE;
BEGIN
  SELECT * INTO v_before FROM public.payment_settings WHERE singleton;
  UPDATE public.payment_settings SET
    accepting_payments = COALESCE((p_payload->>'accepting_payments')::boolean, accepting_payments),
    coming_soon_note = COALESCE(NULLIF(btrim(p_payload->>'coming_soon_note'), ''), coming_soon_note),
    updated_at = now(), updated_by = v_admin
  WHERE singleton;
  PERFORM public._write_audit_event(v_admin, v_admin, 'payment_settings_changed',
    jsonb_build_object('before_accepting', v_before.accepting_payments, 'payload', p_payload));
  RETURN (SELECT to_jsonb(s) FROM public.payment_settings s WHERE singleton);
END;
$$;
GRANT EXECUTE ON FUNCTION public.admin_save_payment_settings(JSONB) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_save_payment_method(p_payload JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin UUID := public._require_staff_permission('payments.settings');
  v_key TEXT := lower(btrim(COALESCE(p_payload->>'key', '')));
  v_status TEXT := NULLIF(p_payload->>'status', '');
  v_row public.payment_method_settings%ROWTYPE;
  v_phone TEXT;
BEGIN
  SELECT * INTO v_row FROM public.payment_method_settings WHERE key = v_key FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'payment_method_not_found' USING ERRCODE = 'P0002'; END IF;
  IF v_status IS NOT NULL AND v_status NOT IN ('available', 'coming_soon', 'unavailable') THEN
    RAISE EXCEPTION 'invalid_status' USING ERRCODE = '22023';
  END IF;
  -- Provider methods (cards, wallets) cannot go live before a provider integration exists.
  IF v_status = 'available' AND v_row.kind = 'provider'
     AND NOT COALESCE((v_row.config->>'integration_ready')::boolean, false) THEN
    RAISE EXCEPTION 'provider_not_integrated' USING ERRCODE = '55000';
  END IF;

  v_phone := CASE WHEN p_payload ? 'whatsapp_phone'
    THEN regexp_replace(COALESCE(p_payload->>'whatsapp_phone', ''), '[^0-9]', '', 'g') END;
  IF v_phone IS NOT NULL AND v_phone <> '' AND char_length(v_phone) NOT BETWEEN 8 AND 15 THEN
    RAISE EXCEPTION 'invalid_whatsapp_phone' USING ERRCODE = '22023';
  END IF;

  UPDATE public.payment_method_settings SET
    label_ar = COALESCE(NULLIF(btrim(p_payload->>'label_ar'), ''), label_ar),
    description_ar = CASE WHEN p_payload ? 'description_ar' THEN NULLIF(btrim(p_payload->>'description_ar'), '') ELSE description_ar END,
    status = COALESCE(v_status, status),
    enabled = COALESCE((p_payload->>'enabled')::boolean, enabled),
    sort_order = COALESCE(NULLIF(p_payload->>'sort_order', '')::int, sort_order),
    instructions_ar = CASE WHEN p_payload ? 'instructions_ar' THEN NULLIF(btrim(p_payload->>'instructions_ar'), '') ELSE instructions_ar END,
    config = config
      || CASE WHEN v_phone IS NOT NULL THEN jsonb_build_object('phone', v_phone) ELSE '{}'::jsonb END
      || CASE WHEN p_payload ? 'whatsapp_template' THEN jsonb_build_object('message_template', left(p_payload->>'whatsapp_template', 2000)) ELSE '{}'::jsonb END,
    updated_at = now(), updated_by = v_admin
  WHERE key = v_key RETURNING * INTO v_row;

  PERFORM public._write_audit_event(v_admin, v_admin, 'payment_method_changed',
    jsonb_build_object('key', v_key, 'payload', p_payload));
  RETURN to_jsonb(v_row);
END;
$$;
GRANT EXECUTE ON FUNCTION public.admin_save_payment_method(JSONB) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_save_bank_account(p_payload JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin UUID := public._require_staff_permission('payments.settings');
  v_id UUID := NULLIF(p_payload->>'id', '')::uuid;
  v_row public.payment_bank_accounts%ROWTYPE;
  v_country TEXT := btrim(COALESCE(p_payload->>'country', ''));
  v_currency TEXT := upper(btrim(COALESCE(p_payload->>'currency', '')));
  v_beneficiary TEXT := btrim(COALESCE(p_payload->>'beneficiary_name', ''));
  v_bank TEXT := btrim(COALESCE(p_payload->>'bank_name', ''));
  v_account TEXT := NULLIF(btrim(COALESCE(p_payload->>'account_number', '')), '');
  v_iban TEXT := NULLIF(upper(regexp_replace(COALESCE(p_payload->>'iban', ''), '\s', '', 'g')), '');
  v_swift TEXT := NULLIF(upper(btrim(COALESCE(p_payload->>'swift', ''))), '');
BEGIN
  IF char_length(v_country) < 2 OR v_currency !~ '^[A-Z]{3}$' OR char_length(v_beneficiary) < 2 OR char_length(v_bank) < 2 THEN
    RAISE EXCEPTION 'invalid_bank_account' USING ERRCODE = '22023';
  END IF;
  IF v_account IS NULL AND v_iban IS NULL THEN
    RAISE EXCEPTION 'account_number_or_iban_required' USING ERRCODE = '22023';
  END IF;
  IF v_iban IS NOT NULL AND v_iban !~ '^[A-Z]{2}[0-9]{2}[A-Z0-9]{8,30}$' THEN
    RAISE EXCEPTION 'invalid_iban' USING ERRCODE = '22023';
  END IF;
  IF v_swift IS NOT NULL AND v_swift !~ '^[A-Z0-9]{8}([A-Z0-9]{3})?$' THEN
    RAISE EXCEPTION 'invalid_swift' USING ERRCODE = '22023';
  END IF;

  IF v_id IS NULL THEN
    INSERT INTO public.payment_bank_accounts (country, currency, beneficiary_name, bank_name, account_number, iban, swift,
      instructions_ar, is_active, sort_order, updated_by)
    VALUES (v_country, v_currency, v_beneficiary, v_bank, v_account, v_iban, v_swift,
      NULLIF(btrim(COALESCE(p_payload->>'instructions_ar', '')), ''),
      COALESCE((p_payload->>'is_active')::boolean, true),
      COALESCE(NULLIF(p_payload->>'sort_order', '')::int, 100), v_admin)
    RETURNING * INTO v_row;
  ELSE
    UPDATE public.payment_bank_accounts SET
      country = v_country, currency = v_currency, beneficiary_name = v_beneficiary, bank_name = v_bank,
      account_number = v_account, iban = v_iban, swift = v_swift,
      instructions_ar = NULLIF(btrim(COALESCE(p_payload->>'instructions_ar', '')), ''),
      is_active = COALESCE((p_payload->>'is_active')::boolean, is_active),
      sort_order = COALESCE(NULLIF(p_payload->>'sort_order', '')::int, sort_order),
      updated_at = now(), updated_by = v_admin
    WHERE id = v_id RETURNING * INTO v_row;
    IF NOT FOUND THEN RAISE EXCEPTION 'bank_account_not_found' USING ERRCODE = 'P0002'; END IF;
  END IF;

  PERFORM public._write_audit_event(v_admin, v_admin, 'bank_account_saved',
    jsonb_build_object('id', v_row.id, 'bank', v_row.bank_name, 'currency', v_row.currency, 'country', v_row.country,
      'is_active', v_row.is_active, 'created', v_id IS NULL));
  RETURN to_jsonb(v_row);
END;
$$;
GRANT EXECUTE ON FUNCTION public.admin_save_bank_account(JSONB) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_delete_bank_account(p_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin UUID := public._require_staff_permission('payments.settings');
  v_row public.payment_bank_accounts%ROWTYPE;
  v_used BOOLEAN;
BEGIN
  SELECT * INTO v_row FROM public.payment_bank_accounts WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'bank_account_not_found' USING ERRCODE = 'P0002'; END IF;
  SELECT EXISTS (SELECT 1 FROM public.payments WHERE bank_account_id = p_id) INTO v_used;
  IF v_used THEN
    -- Keep the payment trail: an account that received requests is only deactivated.
    UPDATE public.payment_bank_accounts SET is_active = false, updated_at = now(), updated_by = v_admin WHERE id = p_id;
  ELSE
    DELETE FROM public.payment_bank_accounts WHERE id = p_id;
  END IF;
  PERFORM public._write_audit_event(v_admin, v_admin, 'bank_account_deleted',
    jsonb_build_object('id', p_id, 'bank', v_row.bank_name, 'soft', v_used));
  RETURN jsonb_build_object('id', p_id, 'deleted', NOT v_used, 'deactivated', v_used);
END;
$$;
GRANT EXECUTE ON FUNCTION public.admin_delete_bank_account(UUID) TO authenticated;

-- Admin proof preview: admins already read the payment-proofs bucket (proofs_admin_select_v2).
