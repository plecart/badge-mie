/**
 * L'adaptateur du widget d'écran d'accueil : branche sur le cœur `./widget-task` ce que l'app
 * utilise — `AsyncStorage`, le coffre du jeton, l'espace local du jeton, `writeDay`, l'horloge,
 * `setTimeout` — et le dessin de `react-native-android-widget` (`./TodayWidget`).
 *
 * Adaptateur mince, non testé, comme `./token-vault` : il importe des modules natifs. L'espace du
 * jeton vient de `./token-space`, comme celui de l'écran de la semaine : le même objet pour un
 * même jeton, si bien que la File d'envoi et l'état local des semaines sérialisent les écritures
 * du widget avec celles de l'app. La phase du bouton reste sur `AsyncStorage`, hors de l'espace.
 */

import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  requestWidgetUpdate,
  type WidgetTaskHandlerProps,
} from "react-native-android-widget";
import { writeDay } from "./api";
import { todayWidget } from "./TodayWidget";
import { tokenSpace } from "./token-space";
import { clearToken, readToken } from "./token-vault";
import {
  currentModel,
  runWidgetTask,
  WIDGET_NAME,
  type WidgetSources,
} from "./widget-task";

/** Ce que lit le widget pour se dessiner, dans l'app. */
const sources: WidgetSources = {
  storage: AsyncStorage,
  readToken,
  space: tokenSpace,
  now: () => new Date(),
};

/**
 * Le gestionnaire de tâche du widget, à enregistrer par `registerWidgetTaskHandler` dans le point
 * d'entrée de l'app ({@link runWidgetTask}).
 *
 * @param props - Ce que la bibliothèque passe à chaque événement du widget.
 */
export function widgetTaskHandler(
  props: WidgetTaskHandlerProps,
): Promise<void> {
  return runWidgetTask(props, {
    ...sources,
    clearToken,
    send: writeDay,
    wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    draw: (model) =>
      props.renderWidget(todayWidget(model, props.widgetInfo.height)),
  });
}

/**
 * Redessine depuis l'app chaque widget posé, du même dessin que le gestionnaire
 * ({@link currentModel}) : à chaque écriture de la File d'envoi de l'app, et quand le jeton change.
 * Sans widget posé, ne fait rien.
 *
 * @returns Une promesse résolue une fois la demande faite ; elle ne rejette jamais : un widget qui
 *   ne se redessine pas ne gêne pas l'app, il se rafraîchit à sa prochaine mise à jour périodique.
 */
export function refreshWidget(): Promise<void> {
  return requestWidgetUpdate({
    widgetName: WIDGET_NAME,
    renderWidget: async ({ height }) =>
      todayWidget(await currentModel(sources), height),
  }).catch(() => undefined);
}
