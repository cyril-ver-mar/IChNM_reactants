-- Команды для SQL Editor в Supabase.
-- Редактор SQL работает от имени владельца базы и НЕ видит вошедшего человека,
-- поэтому здесь почта администратора пишется руками.
-- Кнопки на сайте делают то же самое и сами подставляют вошедшего администратора.

-- Стереть каталог, журналы и всех, кроме одного администратора.
-- Замените почту на свою. Слово УДАЛИТЬ оставьте как есть: это защита от случайного запуска.
-- begin;
-- delete from public.structure_edits;
-- delete from public.search_log;
-- delete from public.access_log;
-- delete from public.movements;
-- delete from public.containers;
-- delete from public.reagents;
-- delete from public.profiles where lower(email) <> lower('ВАША_ПОЧТА');
-- insert into public.settings (key, value) values ('add_reagents', 'admin')
--   on conflict (key) do update set value = excluded.value;
-- commit;

-- Назначить первого администратора (до или после первого входа):
-- insert into public.profiles (email, role, name, active, added_by)
-- values ('ВАША_ПОЧТА', 'admin', 'Администратор', true, 'setup')
-- on conflict (email) do update set role = 'admin', active = true;

-- Восстановление из JSON-файла кнопкой на сайте или командой:
-- npm run restore -- backup.json
-- Файл слишком большой для ручной вставки в SQL Editor, поэтому отдельного SQL-импорта нет.
