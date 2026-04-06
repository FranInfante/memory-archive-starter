insert into public.allowed_users (email)
values
  ('owner@example.com'),
  ('editor@example.com')
on conflict (email) do nothing;
