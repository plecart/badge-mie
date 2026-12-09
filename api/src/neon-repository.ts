/**
 * Le dépôt réel : les tables `utilisateur` et `presence` de la base Neon, lues et écrites par
 * `pg` — l'utilisateur et sa journée de travail, ses présences.
 *
 * La réécriture de l'URL de connexion, sa remise au pool et la forme des requêtes (paramètres,
 * filtre par utilisateur) ont des tests unitaires, `pg` simulé ; leur exécution, frontière tierce
 * (Postgres), s'éprouve contre Neon au déploiement de la Function.
 */

import type { PresenceDay } from "@badge-mie/week";
import { attachDatabasePool } from "@neon/functions";
import { Pool } from "pg";
import type { PresenceRepository } from "./app";

/**
 * L'utilisateur dont le jeton a l'empreinte donnée : `empreinte` est unique, la requête rend au
 * plus une ligne. `pg` envoie un `Buffer` tel quel, en format binaire, que Postgres lit en `bytea`
 * d'après la colonne (`prepareValue` de `pg` 8.23.1, `writeValues` de `pg-protocol` 1.16.1), et
 * rend l'identifiant, un `bigint`, en texte (`parseBigInteger`, `pg-types` 2.2.0) ; lus le
 * 2026-12-06.
 */
const FIND_USER = `
  select id
  from utilisateur
  where empreinte = $1`;

/**
 * Les journées d'un utilisateur sur une plage de dates, bornes comprises. Postgres rend la date
 * et les heures en texte par `to_char`, au format fixé ici quel que soit le `DateStyle` de la
 * session : `pg` lirait sinon une `date` en objet `Date` à minuit local, et une `time` avec ses
 * secondes.
 */
const READ_DAYS = `
  select to_char(jour, 'YYYY-MM-DD') as jour,
         to_char(arrivee, 'HH24:MI') as arrivee,
         to_char(depart, 'HH24:MI') as depart
  from presence
  where utilisateur = $1
    and jour between $2 and $3
  order by jour`;

/**
 * Crée ou remplace la ligne d'un utilisateur pour un jour, en une requête : sur un couple
 * (utilisateur, jour) qui a déjà sa ligne, `on conflict` remplace les deux heures et date la
 * modification, sans toucher aux lignes des autres utilisateurs. `pg` envoie les paramètres sans
 * type (`pg-protocol` 1.16.1) et un `null` JavaScript en `NULL` (`prepareValue` de `pg` 8.23.1,
 * lu le 2026-11-19) : Postgres lit la date et les heures envoyées en texte (`AAAA-MM-JJ`, `HH:MM`)
 * d'après le type de leur colonne, comme les dates de `READ_DAYS` (non vérifié contre Neon pour
 * les heures). Le `check` de la table refuserait un départ qui ne suit pas l'arrivée : la route
 * l'a déjà écarté.
 */
const WRITE_DAY = `
  insert into presence (utilisateur, jour, arrivee, depart)
  values ($1, $2, $3, $4)
  on conflict (utilisateur, jour) do update
    set arrivee = excluded.arrivee,
        depart = excluded.depart,
        modifie_le = now()`;

/**
 * La journée de travail d'un utilisateur, en minutes : la colonne `journee`, un `smallint` que
 * `pg` rend en nombre (`parseInteger` enregistré pour l'OID 21, `int2`, `lib/textParsers.js` de
 * `pg-types` 2.2.0, lu le 2026-12-09).
 *
 * Précondition de `readWorkday` comme de `writeWorkday` : l'utilisateur existe. Son identifiant
 * vient de `findUser`, et aucun script ne supprime d'utilisateur (`jeton` n'a que `creer` et
 * `tourner`). Sans lui, `readWorkday` lèverait une `TypeError`, que Hono rend en 500
 * (`errorHandler` de `dist/hono-base.js`, hono 4.13.19, lu le 2026-12-09), et `writeWorkday`
 * n'écrirait rien.
 */
const READ_WORKDAY = `
  select journee
  from utilisateur
  where id = $1`;

/**
 * Remplace la journée de travail d'un utilisateur, sur sa seule ligne. `pg` envoie le nombre en
 * texte (`toString` de `prepareValue`, `pg` 8.23.1, lu le 2026-12-09), que Postgres lit d'après le
 * type de la colonne, comme les heures de `WRITE_DAY` (non vérifié contre Neon). Le `check` de la
 * colonne refuserait une valeur hors de 1 à 1440 : la route l'a déjà écartée.
 */
const WRITE_WORKDAY = `
  update utilisateur
  set journee = $2
  where id = $1`;

/**
 * Connexions au plus par pool. Chaque isolat de la Function crée le sien : la base en reçoit au
 * plus ce nombre fois les isolats vivants (doc Neon « Neon Functions runtime limits »).
 */
const MAX_CONNECTIONS = 5;

/**
 * Passe l'URL de connexion en `sslmode=verify-full`, quel que soit son mode (absent compris), et
 * garde le reste. `pg` 8 lit déjà `require` ainsi, mais avertit à la première connexion de chaque
 * processus que `pg` 9 lui rendra la sémantique libpq, sans vérifier le certificat (`pg` 8.23.1,
 * `pg-connection-string` 2.14.1, lus le 2026-11-19) : explicite, le mode ne dépend plus du client.
 *
 * @throws {Error} si l'URL est illisible, sans la recopier : elle porte le mot de passe.
 */
export function withVerifiedTls(connectionString: string): string {
  const url = URL.parse(connectionString);
  if (!url) throw new Error("URL de connexion illisible");
  url.searchParams.set("sslmode", "verify-full");
  return url.href;
}

/**
 * Crée le dépôt sur son propre pool `pg`, à appeler une fois par processus : les requêtes
 * partagent ensuite ce pool. `attachDatabasePool` écoute ses erreurs, sans quoi la coupure d'une
 * connexion inactive ferait tomber le processus (doc Neon « Get started with Neon Functions »).
 *
 * @param connectionString - L'URL de connexion poolée (`DATABASE_URL`, injectée par Neon).
 * @throws {Error} si l'URL est illisible (`withVerifiedTls`).
 */
export function createNeonRepository(
  connectionString: string,
): PresenceRepository {
  const url = withVerifiedTls(connectionString);
  const pool = new Pool({ connectionString: url, max: MAX_CONNECTIONS });
  attachDatabasePool(pool);
  return {
    async findUser(fingerprint) {
      const { rows } = await pool.query<{ id: string }>(FIND_USER, [
        fingerprint,
      ]);
      return rows[0] ? Number(rows[0].id) : null;
    },
    async readDays(user, from, to) {
      const { rows } = await pool.query<PresenceDay>(READ_DAYS, [
        user,
        from,
        to,
      ]);
      return rows;
    },
    async writeDay(user, { jour, arrivee, depart }) {
      await pool.query(WRITE_DAY, [user, jour, arrivee, depart]);
    },
    async readWorkday(user) {
      const { rows } = await pool.query<{ journee: number }>(READ_WORKDAY, [
        user,
      ]);
      return rows[0]!.journee;
    },
    async writeWorkday(user, minutes) {
      await pool.query(WRITE_WORKDAY, [user, minutes]);
    },
  };
}
