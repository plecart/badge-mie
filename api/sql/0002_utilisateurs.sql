-- Plusieurs utilisateurs, un jeton chacun (ADR-0001, « Décision », points 3 et 5) : la table
-- `utilisateur`, et une ligne de `presence` par utilisateur et par jour. Le schéma de l'ADR, sauf
-- la colonne du calendrier des congés, que pose #26.
--
-- Les lignes déjà présentes vont à un premier utilisateur. Son nom et le jeton en service sont des
-- paramètres du lancement, jamais écrits dans le dépôt ; la base ne garde que l'empreinte du jeton.
-- Appliqué une fois par branche Neon, en une seule transaction (`api/scripts/migrer.ts`), dans
-- l'ordre de « Mise en service de plusieurs utilisateurs » du `README` :
--   npm run migrer -w api -- sql/0002_utilisateurs.sql --branch <branche> --param nom=<nom> --param jeton=env:<VARIABLE>
-- `<VARIABLE>` : la variable d'`api/.env.local` qui porte le jeton en service.
create table utilisateur (
  id          bigint generated always as identity primary key,
  nom         text not null unique,      -- pour le mainteneur, qui émet et tourne les jetons
  empreinte   bytea not null unique,     -- SHA-256 du jeton ; le jeton lui-même n'est pas stocké
  journee     smallint not null default 510
              check (journee between 1 and 1440) -- durée de la journée de travail, en minutes
);

-- L'empreinte se calcule sur les octets UTF-8 du jeton, comme dans la garde de l'API.
insert into utilisateur (nom, empreinte)
values (current_setting('migration.nom'),
        sha256(convert_to(current_setting('migration.jeton'), 'UTF8')));

alter table presence add column utilisateur bigint references utilisateur;

-- Le premier utilisateur est la seule ligne de sa table.
update presence set utilisateur = (select id from utilisateur);

do $$
begin
  if exists (select 1 from presence where utilisateur is null) then
    raise exception 'presence : des lignes restent sans utilisateur';
  end if;
end
$$;

alter table presence alter column utilisateur set not null;
alter table presence drop constraint presence_pkey;
alter table presence add primary key (utilisateur, jour);
