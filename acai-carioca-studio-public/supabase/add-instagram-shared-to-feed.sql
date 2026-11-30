-- Content Atelier: separa os Trial Reels na aba Live.
-- Só para Reels: true = também aparece no grid do perfil; false = só na aba Reels (ex.: Trial Reels).
-- Fica vazio (null) para posts e carrosséis. Não apaga nada e não muda as regras de segurança (RLS).
alter table public.instagram_media add column if not exists shared_to_feed boolean;
