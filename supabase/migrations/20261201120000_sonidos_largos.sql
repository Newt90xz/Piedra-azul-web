-- Sonido largo de las letras que no se pueden alargar solas (oclusivas) y de la X.
-- Antes se guardaba la consonante pura («b», «p»): la voz la decía cortada o leía
-- otra cosa. Ahora se dice con una e larga («beeee») o sostenida («ksss»). La
-- consonante pura sigue en el código (`union`) para unirla con una vocal («paaaa»).
--
-- Requiere 20261103180000_metricas_banco_plan.sql (tabla letras). Solo actualiza
-- `fonema`; la app que no tenga esta migración usa el sonido del código igual.

insert into public.letras (id, grafema, fonema, sonido, apoyo_articulatorio, orden) values
  ('b', 'B', 'beeee', 'b', 'Labios juntos y se sueltan suave.', 2),
  ('c', 'C', 'queeee', 'k', 'La parte de atrás de la lengua sube y se suelta.', 3),
  ('d', 'D', 'deeee', 'd', 'La lengua toca los dientes de arriba.', 4),
  ('g', 'G', 'gueeee', 'g', 'La parte de atrás de la lengua sube; la garganta vibra.', 7),
  ('k', 'K', 'queeee', 'k', 'La parte de atrás de la lengua sube y se suelta.', 11),
  ('p', 'P', 'peeee', 'p', 'Labios juntos y sale aire de golpe.', 17),
  ('q', 'Q', 'queeee', 'k', 'La parte de atrás de la lengua sube y se suelta.', 18),
  ('t', 'T', 'teeee', 't', 'La lengua toca los dientes y se suelta.', 21),
  ('v', 'V', 'beeee', 'b', 'Labios juntos y se sueltan suave.', 23),
  ('x', 'X', 'ksss', 'x', 'Dos sonidos seguidos: k y s.', 25)
on conflict (id) do update set fonema = excluded.fonema;
