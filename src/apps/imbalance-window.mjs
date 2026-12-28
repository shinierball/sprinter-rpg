/**
 * The AI Imbalance window (house rule): the GM's control for the dial. A stage select in rank order with each stage's
 * effects in one line. GM only. The controls write a world setting, not a document, so none has a `name`: they are
 * `data-change-action` controls handled in `DEFAULT_OPTIONS.actions`.
 */
import { COGToolApp } from './tool-app.mjs';
import { SYSTEM_PATH } from '../constants.mjs';
import { setImbalance } from '../utils/imbalance/imbalance-setting.mjs';
import { imbalanceWindowContext } from '../utils/imbalance/window-context.mjs';
import { langText } from '../utils/lang-text.mjs';
import { runningStreams, stopMobStream } from '../documents/imbalance/mob-stream.mjs';
import { openMobStreamDialog } from './mob-stream-dialog.mjs';

const windowText = langText({
  'COG.Imbalance.Window.Title': 'AI Imbalance',
  'COG.Imbalance.Window.GmOnly': 'Only the GM sees the AI Imbalance window.'
});

export class COGImbalanceWindow extends COGToolApp {
  static DEFAULT_OPTIONS = {
    id: 'cog-imbalance-window',
    classes: ['cog-app', 'cog-imbalance-window'],
    position: { width: 420, height: 'auto' },
    window: { title: 'COG.Imbalance.Window.Title', resizable: false },
    actions: {
      setStage: COGImbalanceWindow.#onSetStage,
      setDrift: COGImbalanceWindow.#onSetDrift,
      stopStream: COGImbalanceWindow.#onStopStream,
      startStream: COGImbalanceWindow.#onStartStream
    }
  };

  static PARTS = {
    content: { template: `${SYSTEM_PATH}/templates/apps/imbalance-window/imbalance-window.hbs` }
  };

  /** A player is told why and nothing opens. @override */
  static mayOpen() {
    if (globalThis.game?.user?.isGM) return true;
    globalThis.ui?.notifications?.warn?.(windowText('COG.Imbalance.Window.GmOnly'));
    return false;
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    if (!context.isGM) return Object.assign(context, { stages: [], gmOnlyText: windowText('COG.Imbalance.Window.GmOnly') });
    return Object.assign(context, imbalanceWindowContext(undefined, { streams: runningStreams() }));
  }

  static async #onSetStage(event, target) {
    await setImbalance({ stage: String(target.value ?? '') });
    await this.render();
  }

  static async #onSetDrift(event, target) {
    await setImbalance({ drift: String(target.value ?? '') });
    await this.render();
  }

  static async #onStopStream(event, target) {
    await stopMobStream(globalThis.canvas?.scene, String(target.dataset?.streamId ?? ''));
    await this.render();
  }

  static async #onStartStream() {
    await openMobStreamDialog();
    await this.render();
  }
}
