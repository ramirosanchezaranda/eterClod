-- La computadora la llama cada tanto para que el proyecto gratis registre actividad. No lee ni guarda nada.
create function public.ping() returns integer language sql stable security invoker set search_path = '' as $$ select 1 $$;
revoke all on function public.ping() from public;
grant execute on function public.ping() to anon;
