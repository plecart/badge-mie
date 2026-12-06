/**
 * La ligne de commande des scripts que le mainteneur lance depuis le poste (`migrer.ts`,
 * `jeton.ts`) : leurs refus d'usage, la branche Neon que chacun exige, et leur lancement par npm.
 */

/** Une erreur d'usage : la raison, puis la forme attendue de la commande. */
export function usageError(usage: string, reason: string): Error {
  return new Error(`${reason}\n${usage}`);
}

/**
 * Lit la ligne de commande par `parse` — un `parseArgs` qui déclare l'option `--branch` —, puis
 * exige la branche. Toute faute lève une erreur d'usage, avant que rien ne soit lu ni connecté.
 *
 * @param usage - La forme attendue de la commande, ajoutée à chaque refus.
 * @param parse - La lecture des arguments ; ce qu'elle lève devient une erreur d'usage.
 * @returns Ce que rend `parse`, et la branche, non vide.
 * @throws {Error} si `parse` lève (option inconnue, valeur manquante), ou si `--branch` manque, est
 *   vide ou commence par un tiret (la CLI `neon` le lirait en option).
 */
export function parseBranchCommand<
  T extends { values: { branch?: string | undefined } },
>(usage: string, parse: () => T): T & { branch: string } {
  let parsed: T;
  try {
    parsed = parse();
  } catch (error) {
    throw usageError(usage, (error as Error).message);
  }
  const { branch } = parsed.values;
  if (!branch || branch.startsWith("-")) {
    throw usageError(usage, "branche attendue : --branch <branche>");
  }
  return { ...parsed, branch };
}

/**
 * Lance `main` sur les arguments et l'environnement du processus. Une erreur s'affiche par son
 * message seul, sans la pile — la cause se lit sans le détail du script —, et le processus sort
 * en erreur.
 */
export function run(
  main: (args: string[], env: NodeJS.ProcessEnv) => Promise<void>,
): void {
  main(process.argv.slice(2), process.env).catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
