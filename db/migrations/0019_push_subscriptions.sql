-- M7 Notifications: real OS push, not just the in-app bell. One row per
-- device/browser that opted in. Role is captured at subscribe time (not
-- joined live against the roles sheet) so sending a push never depends on an
-- external fetch — same tradeoff the notifications table already makes with
-- recipient_role.

create table if not exists push_subscriptions (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  username text not null,
  role text,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text
);
create index if not exists push_subscriptions_username_idx on push_subscriptions (username);
create index if not exists push_subscriptions_role_idx on push_subscriptions (role);
