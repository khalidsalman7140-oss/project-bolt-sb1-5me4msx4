/*
# Create Baseer AI history and settings

1. New Tables
- `baseer_analyses`: shared product history for this no-login first release, storing the question, answer, analysis type, and optional metadata without storing image binaries.
- `baseer_settings`: shared product preferences for voice, language, and reading speed.
2. Security
- Enable RLS on both tables.
- Grant only the CRUD operations used by the web app to anon and authenticated.
- Because this first release has no sign-in screen, policies intentionally permit the shared no-login workspace.
3. Privacy
- Images are never persisted by these tables; only user-visible analysis text and non-sensitive metadata are retained.
*/

CREATE TABLE IF NOT EXISTS public.baseer_analyses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mode text NOT NULL CHECK (mode IN ('scene', 'objects', 'ocr', 'question')),
  question text,
  answer text NOT NULL,
  confidence numeric CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 1)),
  source text NOT NULL DEFAULT 'camera' CHECK (source IN ('camera', 'upload')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS baseer_analyses_created_at_idx ON public.baseer_analyses (created_at DESC);

ALTER TABLE public.baseer_analyses ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, DELETE ON public.baseer_analyses TO anon, authenticated;

DROP POLICY IF EXISTS "Baseer history is readable" ON public.baseer_analyses;
CREATE POLICY "Baseer history is readable" ON public.baseer_analyses FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "Baseer history can be created" ON public.baseer_analyses;
CREATE POLICY "Baseer history can be created" ON public.baseer_analyses FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "Baseer history can be deleted" ON public.baseer_analyses;
CREATE POLICY "Baseer history can be deleted" ON public.baseer_analyses FOR DELETE TO anon, authenticated USING (true);

CREATE TABLE IF NOT EXISTS public.baseer_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  language text NOT NULL DEFAULT 'ar-SA',
  voice_enabled boolean NOT NULL DEFAULT true,
  speech_rate numeric NOT NULL DEFAULT 1 CHECK (speech_rate >= 0.5 AND speech_rate <= 2),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.baseer_settings ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON public.baseer_settings TO anon, authenticated;

DROP POLICY IF EXISTS "Baseer settings are readable" ON public.baseer_settings;
CREATE POLICY "Baseer settings are readable" ON public.baseer_settings FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "Baseer settings can be created" ON public.baseer_settings;
CREATE POLICY "Baseer settings can be created" ON public.baseer_settings FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "Baseer settings can be updated" ON public.baseer_settings;
CREATE POLICY "Baseer settings can be updated" ON public.baseer_settings FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

INSERT INTO public.baseer_settings (id)
VALUES (true)
ON CONFLICT (id) DO NOTHING;