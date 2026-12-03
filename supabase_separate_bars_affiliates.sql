-- ============================================================================
-- BarPilot — Separazione automatica iscritti BAR vs AFFILIATI su Supabase
-- Eseguire una sola volta su Supabase -> SQL Editor -> Run
-- Progetto: https://cprxxxlgaofopmogeuer.supabase.co
-- ============================================================================

-- 1. Tabella dedicata agli iscritti come BAR
CREATE TABLE IF NOT EXISTS public.bars (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT UNIQUE NOT NULL,
  bar_name TEXT,
  owner_name TEXT,
  phone TEXT,
  city TEXT,
  vat_number TEXT,
  invite_code TEXT,
  plan TEXT DEFAULT 'BarPilot Pro 59€',
  status TEXT DEFAULT 'trial',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Tabella dedicata agli iscritti come AFFILIATI
CREATE TABLE IF NOT EXISTS public.affiliates (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT UNIQUE NOT NULL,
  first_name TEXT,
  last_name TEXT,
  full_name TEXT,
  phone TEXT,
  affiliate_code TEXT,
  status TEXT DEFAULT 'active',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Abilita RLS (sicurezza)
ALTER TABLE public.bars ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.affiliates ENABLE ROW LEVEL SECURITY;

-- Policy: ogni utente può leggere solo la propria riga; service_role ha accesso completo
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'bars' AND policyname = 'bars_select_own') THEN
    CREATE POLICY bars_select_own ON public.bars FOR SELECT USING (auth.uid() = id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'affiliates' AND policyname = 'affiliates_select_own') THEN
    CREATE POLICY affiliates_select_own ON public.affiliates FOR SELECT USING (auth.uid() = id);
  END IF;
END $$;

-- 3. Trigger automatico su auth.users: smista ogni iscrizione in public.bars o public.affiliates
CREATE OR REPLACE FUNCTION public.sync_auth_user_to_bars_or_affiliates()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  meta JSONB := COALESCE(NEW.raw_user_meta_data, '{}'::jsonb);
  is_aff BOOLEAN;
  is_bar_acc BOOLEAN;
BEGIN
  is_aff := (
    COALESCE(meta->>'account_type', '') = 'affiliate'
    OR COALESCE(meta->>'user_type', '') = 'affiliate'
    OR COALESCE(meta->>'registered_from', '') = 'affiliazioni'
    OR COALESCE((meta->>'is_affiliate')::boolean, false) = true
  );

  is_bar_acc := (
    COALESCE(meta->>'account_type', '') = 'bar'
    OR COALESCE(meta->>'user_type', '') = 'bar'
    OR COALESCE((meta->>'is_bar')::boolean, false) = true
    OR NULLIF(TRIM(COALESCE(meta->>'bar_name', meta->>'barName', meta->>'Nome bar', '')), '') IS NOT NULL
  );

  IF is_aff THEN
    INSERT INTO public.affiliates (
      id, email, first_name, last_name, full_name, phone, affiliate_code, status, created_at, updated_at
    ) VALUES (
      NEW.id,
      LOWER(COALESCE(NEW.email, '')),
      COALESCE(meta->>'first_name', meta->>'affiliate_first_name', ''),
      COALESCE(meta->>'last_name', meta->>'affiliate_last_name', ''),
      COALESCE(meta->>'full_name', meta->>'affiliate_name', ''),
      COALESCE(meta->>'phone', meta->>'affiliate_phone', NEW.phone, ''),
      COALESCE(meta->>'affiliate_code', ''),
      COALESCE(meta->>'affiliate_status', 'active'),
      COALESCE(NEW.created_at, NOW()),
      NOW()
    )
    ON CONFLICT (id) DO UPDATE SET
      email = EXCLUDED.email,
      first_name = EXCLUDED.first_name,
      last_name = EXCLUDED.last_name,
      full_name = EXCLUDED.full_name,
      phone = EXCLUDED.phone,
      affiliate_code = EXCLUDED.affiliate_code,
      status = EXCLUDED.status,
      updated_at = NOW();
  END IF;

  IF is_bar_acc THEN
    INSERT INTO public.bars (
      id, email, bar_name, owner_name, phone, city, vat_number, invite_code, plan, status, created_at, updated_at
    ) VALUES (
      NEW.id,
      LOWER(COALESCE(NEW.email, '')),
      COALESCE(meta->>'bar_name', meta->>'barName', meta->>'Nome bar', ''),
      COALESCE(meta->>'owner_name', meta->>'full_name', meta->>'name', ''),
      COALESCE(meta->>'phone', meta->>'phone_number', NEW.phone, ''),
      COALESCE(meta->>'city', meta->>'Città', meta->>'citta', ''),
      COALESCE(meta->>'vat_number', meta->>'partita_iva', meta->>'piva', ''),
      COALESCE(meta->>'invite_code', meta->>'codice_invito', meta->>'Codice Invito', ''),
      COALESCE(meta->>'plan', 'BarPilot Pro 59€'),
      COALESCE(meta->>'status', 'trial'),
      COALESCE(NEW.created_at, NOW()),
      NOW()
    )
    ON CONFLICT (id) DO UPDATE SET
      email = EXCLUDED.email,
      bar_name = EXCLUDED.bar_name,
      owner_name = EXCLUDED.owner_name,
      phone = EXCLUDED.phone,
      city = EXCLUDED.city,
      vat_number = EXCLUDED.vat_number,
      invite_code = EXCLUDED.invite_code,
      plan = EXCLUDED.plan,
      status = EXCLUDED.status,
      updated_at = NOW();
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_auth_user_to_bars_or_affiliates ON auth.users;
CREATE TRIGGER trg_sync_auth_user_to_bars_or_affiliates
AFTER INSERT OR UPDATE ON auth.users
FOR EACH ROW
EXECUTE FUNCTION public.sync_auth_user_to_bars_or_affiliates();

-- 4. Popola subito le due tabelle con gli utenti già esistenti in auth.users
INSERT INTO public.affiliates (id, email, first_name, last_name, full_name, phone, affiliate_code, status, created_at, updated_at)
SELECT
  u.id,
  LOWER(COALESCE(u.email, '')),
  COALESCE(u.raw_user_meta_data->>'first_name', u.raw_user_meta_data->>'affiliate_first_name', ''),
  COALESCE(u.raw_user_meta_data->>'last_name', u.raw_user_meta_data->>'affiliate_last_name', ''),
  COALESCE(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'affiliate_name', ''),
  COALESCE(u.raw_user_meta_data->>'phone', u.raw_user_meta_data->>'affiliate_phone', u.phone, ''),
  COALESCE(u.raw_user_meta_data->>'affiliate_code', ''),
  COALESCE(u.raw_user_meta_data->>'affiliate_status', 'active'),
  u.created_at,
  NOW()
FROM auth.users u
WHERE
  COALESCE(u.raw_user_meta_data->>'account_type', '') = 'affiliate'
  OR COALESCE(u.raw_user_meta_data->>'registered_from', '') = 'affiliazioni'
  OR COALESCE((u.raw_user_meta_data->>'is_affiliate')::boolean, false) = true
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.bars (id, email, bar_name, owner_name, phone, city, vat_number, invite_code, plan, status, created_at, updated_at)
SELECT
  u.id,
  LOWER(COALESCE(u.email, '')),
  COALESCE(u.raw_user_meta_data->>'bar_name', u.raw_user_meta_data->>'barName', u.raw_user_meta_data->>'Nome bar', ''),
  COALESCE(u.raw_user_meta_data->>'owner_name', u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name', ''),
  COALESCE(u.raw_user_meta_data->>'phone', u.raw_user_meta_data->>'phone_number', u.phone, ''),
  COALESCE(u.raw_user_meta_data->>'city', u.raw_user_meta_data->>'Città', u.raw_user_meta_data->>'citta', ''),
  COALESCE(u.raw_user_meta_data->>'vat_number', u.raw_user_meta_data->>'partita_iva', u.raw_user_meta_data->>'piva', ''),
  COALESCE(u.raw_user_meta_data->>'invite_code', u.raw_user_meta_data->>'codice_invito', u.raw_user_meta_data->>'Codice Invito', ''),
  COALESCE(u.raw_user_meta_data->>'plan', 'BarPilot Pro 59€'),
  COALESCE(u.raw_user_meta_data->>'status', 'trial'),
  u.created_at,
  NOW()
FROM auth.users u
WHERE
  COALESCE(u.raw_user_meta_data->>'account_type', '') = 'bar'
  OR COALESCE((u.raw_user_meta_data->>'is_bar')::boolean, false) = true
  OR NULLIF(TRIM(COALESCE(u.raw_user_meta_data->>'bar_name', u.raw_user_meta_data->>'barName', u.raw_user_meta_data->>'Nome bar', '')), '') IS NOT NULL
ON CONFLICT (id) DO NOTHING;
