/**
 * L'application HTTP de Badge Mie (ADR-0001, « Décision », points 3, 5 et 6) : les journées de
 * présence et le réglage de la durée de la journée de travail de chaque utilisateur. Elle ne lit
 * ni l'environnement ni l'horloge : ce dont elle dépend arrive en argument de {@link createApp}.
 */

import { createHash } from "node:crypto";
import {
  departureFollowsArrival,
  isIsoDate,
  isMonday,
  isTimeOrNull,
  isWorkdayMinutes,
  type PresenceDay,
  weekDates,
} from "@badge-mie/week";
import { Hono, type MiddlewareHandler } from "hono";

/**
 * L'accès aux utilisateurs, à leurs présences et à leur journée de travail, injecté :
 * l'application ne connaît pas la base. Un utilisateur s'y désigne par son identifiant, que seul
 * {@link PresenceRepository.findUser} donne.
 */
export interface PresenceRepository {
  /**
   * Rend l'identifiant de l'utilisateur dont le jeton a cette empreinte, ou `null` si aucun ne la
   * porte. Ne crée jamais d'utilisateur.
   *
   * @param fingerprint - L'empreinte SHA-256 du jeton, 32 octets.
   */
  findUser(fingerprint: Buffer): Promise<number | null>;
  /**
   * Rend les journées de l'utilisateur enregistrées entre deux dates `AAAA-MM-JJ`, bornes
   * comprises ; un jour sans ligne n'y figure pas.
   */
  readDays(user: number, from: string, to: string): Promise<PresenceDay[]>;
  /**
   * Crée ou remplace la ligne de l'utilisateur au jour `day.jour` par les heures de `day` :
   * rejouée, l'écriture laisse le même état. Deux heures `null` laissent une ligne aux heures
   * nulles, que la lecture rend telle quelle.
   *
   * Précondition : `day` a passé les contrôles de `PUT /jours/:date` (voir {@link createApp}).
   */
  writeDay(user: number, day: PresenceDay): Promise<void>;
  /**
   * Rend la durée de la journée de travail de l'utilisateur, en minutes : 510 tant qu'il n'en a
   * pas écrit d'autre.
   */
  readWorkday(user: number): Promise<number>;
  /**
   * Remplace la durée de la journée de travail de l'utilisateur.
   *
   * Précondition : `minutes` est un entier de 1 à 1440 ({@link isWorkdayMinutes}), contrôle fait
   * par `PUT /reglages` (voir {@link createApp}).
   */
  writeWorkday(user: number, minutes: number): Promise<void>;
}

/** Ce que la garde pose sur le contexte d'une requête admise : l'identifiant de son utilisateur. */
type UserEnv = { Variables: { user: number } };

/** `Bearer <jeton>` : le schéma exact, une seule espace, un jeton non vide et sans espace. */
const BEARER = /^Bearer (\S+)$/;

/**
 * L'empreinte SHA-256 d'un jeton, sur ses octets UTF-8 : celle que garde la table `utilisateur`,
 * qu'écrit le script `jeton` (`scripts/jeton.ts`) et que cherche la garde.
 */
export function tokenFingerprint(token: string): Buffer {
  return createHash("sha256").update(token).digest();
}

/**
 * Garde du jeton : l'en-tête `Authorization` doit être exactement `Bearer <jeton>`, et l'empreinte
 * SHA-256 du jeton celle d'un utilisateur du dépôt, qui devient l'utilisateur de la requête. Sinon
 * — en-tête absent, autre schéma, autre forme ou empreinte inconnue — 401, avant toute lecture ou
 * écriture des présences ; une forme fautive n'atteint pas le dépôt.
 *
 * Le dépôt compare des empreintes, jamais des jetons : une comparaison qui s'arrête au premier
 * octet différent ne renseigne que sur l'empreinte, que l'appelant ne peut pas choisir octet par
 * octet. C'est ce qui dispense d'une comparaison en temps constant.
 */
function requireUser(
  repository: PresenceRepository,
): MiddlewareHandler<UserEnv> {
  return async (c, next) => {
    const token = BEARER.exec(c.req.header("Authorization") ?? "")?.[1];
    const user =
      token === undefined
        ? null
        : await repository.findUser(tokenFingerprint(token));
    if (user === null) {
      return c.text("Unauthorized", 401, { "WWW-Authenticate": "Bearer" });
    }
    c.set("user", user);
    await next();
  };
}

/**
 * Rend les journées d'une semaine de l'utilisateur, du lundi au dimanche, une par jour : le dépôt
 * ne rend que les jours qui ont une ligne, les autres prennent des heures `null`.
 */
async function readWeek(
  repository: PresenceRepository,
  user: number,
  monday: string,
): Promise<PresenceDay[]> {
  const dates = weekDates(monday);
  const days = await repository.readDays(user, monday, dates.at(-1)!);
  const byDate = new Map(days.map((day) => [day.jour, day]));
  return dates.map((jour) => ({
    jour,
    arrivee: byDate.get(jour)?.arrivee ?? null,
    depart: byDate.get(jour)?.depart ?? null,
  }));
}

/**
 * Lit le corps brut d'une requête comme un objet JSON, dont les clés restent à vérifier.
 *
 * @param text - Le corps brut de la requête.
 * @returns L'objet décodé, ou `undefined` si le texte n'est pas du JSON ou n'est pas un objet.
 */
function parseObject(text: string): Record<string, unknown> | undefined {
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return undefined;
  }
  return typeof body === "object" && body !== null
    ? (body as Record<string, unknown>)
    : undefined;
}

/**
 * Lit les deux heures du corps d'un `PUT /jours/:date`.
 *
 * Les clés en plus s'ignorent. Une clé absente se lit `undefined`, qui n'est ni `null` ni une
 * heure : elle est refusée comme une heure invalide. L'ordre des deux heures n'est pas vérifié ici.
 *
 * @param text - Le corps brut de la requête.
 * @returns `{ arrivee, depart }`, ou `undefined` si le texte n'est pas un objet JSON, ou si l'une
 *   des deux clés manque ou ne vaut ni `null` ni une heure `HH:MM`.
 */
function parseHours(
  text: string,
): Pick<PresenceDay, "arrivee" | "depart"> | undefined {
  const { arrivee, depart } = parseObject(text) ?? {};
  return isTimeOrNull(arrivee) && isTimeOrNull(depart)
    ? { arrivee, depart }
    : undefined;
}

/**
 * Lit la durée de la journée de travail du corps d'un `PUT /reglages`.
 *
 * Les clés en plus s'ignorent, comme pour {@link parseHours} ; une clé `journee` absente se lit
 * `undefined`, refusée.
 *
 * @param text - Le corps brut de la requête.
 * @returns La valeur de `journee`, ou `undefined` si le texte n'est pas un objet JSON, ou si
 *   `journee` n'est pas un entier de 1 à 1440 ({@link isWorkdayMinutes}).
 */
function parseWorkday(text: string): number | undefined {
  const journee = parseObject(text)?.journee;
  return isWorkdayMinutes(journee) ? journee : undefined;
}

/**
 * Crée l'application et ses quatre routes. La garde du jeton passe avant tout le reste, route
 * inconnue comprise, et chaque route ne lit et n'écrit que les journées ou la journée de travail
 * de l'utilisateur du jeton (ADR-0001, « Décision », points 3, 5 et 6).
 *
 * `GET /semaines/:lundi` rend 400 si `:lundi` n'est pas un lundi `AAAA-MM-JJ` réel, et sinon les
 * 7 journées `{ jour, arrivee, depart }` de la semaine de l'utilisateur, du lundi au dimanche.
 *
 * `PUT /jours/:date` crée ou remplace la journée `:date` par les heures `{ arrivee, depart }` de
 * son corps JSON, et rend 204 sans corps ; rejoué, il laisse le même état (ADR-0001,
 * « Décision », point 4). N'importe quel jour de la semaine s'écrit, samedi et dimanche compris
 * (ADR-0001, « Décision », point 6). Il rend 400 sans rien écrire si `:date` n'est pas une date
 * `AAAA-MM-JJ` réelle, contrôle fait avant de lire le corps ; si le corps n'est pas un objet JSON
 * dont les clés `arrivee` et `depart` valent chacune `null` ou une heure `HH:MM` (les autres clés
 * s'ignorent) ; ou si le départ ne suit pas l'arrivée ({@link departureFollowsArrival}). Un départ
 * sans arrivée est admis, comme par la table `presence`. Une date future n'est pas contrôlée :
 * l'API ne lit pas l'horloge, et l'heure du téléphone fait foi, corrigeable à la main (PRD #1,
 * « Hors périmètre », horloge serveur de référence).
 *
 * `GET /reglages` rend les réglages de l'utilisateur, `{ journee }` : la durée de sa journée de
 * travail, en minutes (ADR-0001, « Décision », points 5 et 6).
 *
 * `PUT /reglages` remplace cette durée par la clé `journee` de son corps JSON, et rend 204 sans
 * corps. Il rend 400 sans rien écrire si le corps n'est pas un objet JSON, ou si `journee` n'est
 * pas un entier de 1 à 1440, la borne du `check` de la colonne `journee`
 * ({@link isWorkdayMinutes}) ; les autres clés s'ignorent.
 *
 * @param options.repository - Le dépôt des utilisateurs, de leurs présences et de leur journée
 *   de travail.
 */
export function createApp({
  repository,
}: {
  repository: PresenceRepository;
}): Hono<UserEnv> {
  const app = new Hono<UserEnv>();
  app.use(requireUser(repository));

  app.get("/semaines/:lundi", async (c) => {
    const monday = c.req.param("lundi");
    if (!isMonday(monday)) {
      return c.text("lundi invalide : attendu un lundi AAAA-MM-JJ", 400);
    }
    return c.json(await readWeek(repository, c.get("user"), monday));
  });

  app.put("/jours/:date", async (c) => {
    const jour = c.req.param("date");
    if (!isIsoDate(jour)) {
      return c.text("date invalide : attendu une date AAAA-MM-JJ", 400);
    }
    const hours = parseHours(await c.req.text());
    if (!hours) {
      return c.text(
        "corps invalide : attendu { arrivee, depart }, chaque heure HH:MM ou null",
        400,
      );
    }
    if (!departureFollowsArrival(hours.arrivee, hours.depart)) {
      return c.text("départ invalide : attendu un départ après l'arrivée", 400);
    }
    await repository.writeDay(c.get("user"), { jour, ...hours });
    return c.body(null, 204);
  });

  app.get("/reglages", async (c) =>
    c.json({ journee: await repository.readWorkday(c.get("user")) }),
  );

  app.put("/reglages", async (c) => {
    const journee = parseWorkday(await c.req.text());
    if (journee === undefined) {
      return c.text(
        "corps invalide : attendu { journee }, un entier de minutes de 1 à 1440",
        400,
      );
    }
    await repository.writeWorkday(c.get("user"), journee);
    return c.body(null, 204);
  });

  return app;
}
