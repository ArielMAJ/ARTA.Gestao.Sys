-- The app, with its key
INSERT INTO apps (
  slug, name, app_url, login_methods, idle_minutes, max_minutes, one_login, is_active,
  created_at, updated_at
)
VALUES (
  'gestao', 'ARTA Gestão de Empresas', :'site', '["password"]',
  :idle, :most, true, true, now(), now()
)
ON CONFLICT DO NOTHING;

INSERT INTO app_keys (app_id, key_hash, created_at, updated_at)
SELECT id, :'key', now(), now() FROM apps WHERE slug = 'gestao'
ON CONFLICT DO NOTHING;

-- The numbers are far from the ones of who creates an account, which begin with 1. The
-- password is of no use: nothing is the hash of it
INSERT INTO users (
  id, public_id, name, email, password, user_type_id, is_active, is_blocked,
  created_at, updated_at
)
SELECT
  number, id::uuid, name, email, 'nobody',
  (SELECT id FROM user_types WHERE title = 'USER'), true, false, now(), now()
FROM (VALUES
  (2000000001, '5a6c1f0e-0000-4000-8000-000000000ada', 'Ada Admin', 'ada@example.com'),
  (2000000002, '5a6c1f0e-0000-4000-8000-000000000a2a', 'Ana Admin', 'ana@example.com')
) AS people (number, id, name, email)
ON CONFLICT DO NOTHING;
