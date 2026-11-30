-- «Conejo» reemplaza a «coneja» (mismo pictograma). El dibujo no muestra si es
-- macho o hembra: se nombra con la forma general, como lo dice un niño. La
-- palabra venía del cuento retirado «Tito y la coneja».
-- Las palabras con dibujo de mujer (doctora, profesora, abuela…) no cambian.

insert into public.palabras (id, texto, silabas, emoji, tema) values
  ('conejo', 'conejo', array['co', 'ne', 'jo'], '🐰', 'animales')
on conflict (id) do update
  set texto = excluded.texto, silabas = excluded.silabas, emoji = excluded.emoji, tema = excluded.tema, activa = true;

-- Se desactiva en vez de borrarse: la app agrega al banco las palabras activas
-- que no conoce, y «coneja» volvería a salir junto a «conejo».
update public.palabras set activa = false where id = 'coneja';
