/**
 * La racine de l'application : charge les polices, le jeton, l'espace local du jeton et la journée
 * de travail réglée gardée dans cet espace, puis choisit l'écran. Sans routeur, deux écrans :
 * celui du jeton tant qu'aucun n'est enregistré, celui de la semaine ensuite, sur les données de
 * son jeton (issue #68). Au premier lancement de cette version, l'ouverture de l'espace du jeton
 * du coffre y reprend les données des anciennes clés fixes, si le widget ne l'a pas déjà fait
 * (`openSpace` de `./local-space`).
 */

import { useFonts } from "expo-font";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";
import type { Session } from "./local-space";
import { readCachedWorkday } from "./settings-store";
import { FONT_SOURCES } from "./theme";
import { TokenScreen } from "./TokenScreen";
import { tokenSpace } from "./token-space";
import { clearToken, readToken } from "./token-vault";
import { WeekScreen } from "./WeekScreen";
import { refreshWidget } from "./widget-handler";

/**
 * Une session de l'app : un jeton, son espace local, et la journée réglée lue du cache de cet
 * espace, que l'écran de la semaine affiche dès son ouverture, sans attendre le serveur.
 */
type AppSession = Session & { workday: number };

/**
 * Ouvre la session d'un jeton : son espace local, par `./token-space`, puis la journée réglée de
 * son cache, dont la lecture ne lève jamais (`readCachedWorkday`).
 */
async function openSession(token: string): Promise<AppSession> {
  const storage = await tokenSpace(token);
  return { token, storage, workday: await readCachedWorkday(storage) };
}

export function App() {
  const [fontsLoaded, fontError] = useFonts(FONT_SOURCES);
  // `undefined` tant que le coffre et l'espace n'ont pas répondu, `null` sans jeton.
  const [session, setSession] = useState<AppSession | null>();

  useEffect(() => {
    // Un coffre illisible vaut un coffre vide, comme un espace qui ne s'ouvre pas : le jeton se
    // ressaisit, et sa validation retente l'ouverture.
    readToken()
      .then((token) => (token === null ? null : openSession(token)))
      .then(setSession, () => setSession(null));
  }, []);

  /**
   * Le jeton saisi est reconnu et enregistré, son espace déjà ouvert par sa vérification : l'écran
   * de la semaine s'ouvre, et le widget se redessine pour pointer.
   */
  function acceptToken(accepted: string) {
    void openSession(accepted).then(setSession, () => setSession(null));
    void refreshWidget();
  }

  /**
   * Le serveur a refusé le jeton : il quitte le coffre, l'écran du jeton revient, et le widget
   * renvoie vers l'app une fois le coffre vidé. Son espace reste tel quel.
   */
  function forgetToken() {
    setSession(null);
    // Un effacement manqué laisse l'ancien jeton, que le prochain refus renverra ici et que la
    // saisie suivante remplacera.
    void clearToken()
      .catch(() => {})
      .then(refreshWidget);
  }

  // Une police qui ne charge pas laisse place à celle du système, plutôt qu'à un écran vide.
  if ((!fontsLoaded && !fontError) || session === undefined) return null;

  return (
    <SafeAreaProvider>
      <StatusBar style="auto" />
      {session === null ? (
        <TokenScreen onAccepted={acceptToken} />
      ) : (
        <WeekScreen
          token={session.token}
          storage={session.storage}
          initialWorkday={session.workday}
          onTokenRejected={forgetToken}
        />
      )}
    </SafeAreaProvider>
  );
}
