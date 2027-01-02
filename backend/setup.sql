create extension if not exists http with schema extensions;

do $$
declare s text;
begin
  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '30000');
  select content into s from extensions.http_get(
    'https://raw.githubusercontent.com/PIPP9/prime_gacha/main/backend/schema.sql')
  where status = 200;
  if s is null or position(E'\ncommit;' in s) = 0 then
    raise exception '파일을 받지 못했어요';
  end if;
  execute split_part(split_part(s, E'\nbegin;\n', 2), E'\ncommit;', 1);
end $$;

select '준비가 끝났어요' as "결과",
  (select count(*) from game.primes) as "소수",
  (select count(*) from game.features) as "특징";
