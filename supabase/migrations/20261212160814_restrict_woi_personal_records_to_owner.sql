create policy "Account owns vocab_gois" on public.vocab_gois
    for all to authenticated
    using ((select auth.uid()) = user_id)
    with check ((select auth.uid()) = user_id);
alter table public.vocab_gois enable row level security;

create policy "Account owns learning_resources" on public.learning_resources
    for all to authenticated
    using ((select auth.uid()) = user_id)
    with check ((select auth.uid()) = user_id);
alter table public.learning_resources enable row level security;

create policy "Account owns ai_prompts" on public.ai_prompts
    for all to authenticated
    using ((select auth.uid()) = user_id)
    with check ((select auth.uid()) = user_id);
alter table public.ai_prompts enable row level security;
