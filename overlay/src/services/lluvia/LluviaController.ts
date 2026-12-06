import {
  AppState,
  NativeEventEmitter,
  PermissionsAndroid,
  Platform,
  type AppStateStatus,
  type NativeEventSubscription,
} from 'react-native';

import {reaction} from 'mobx';

import NativeLluvia from '../../specs/NativeLluvia';
import {lluviaStore} from '../../store/LluviaStore';
import {lluviaModelsStore} from '../../store/LluviaModelsStore';
import {modelStore, voiceModeStore} from '../../store';
import {ModelOrigin} from '../../utils/types';

import {setLluviaAlwaysOn} from './alwaysOnFlag';

/** Espera antes de volver a escuchar "lluvia" cuando termina el modo voz (evita oír la cola del TTS). */
const RESUME_DELAY_MS = 700;
/** Espera entre navegar al chat y pedir el modo voz. */
const NAVIGATE_SETTLE_MS = 250;

const COPY = {
  title: 'Lluvia está escuchando',
  text: 'Decí "lluvia" para hablar',
  stopLabel: 'Apagar',
  channelName: 'Lluvia siempre activo',
};

/**
 * Orquesta el modo "siempre activo": enciende/apaga el servicio nativo,
 * lo pausa mientras el modo voz usa el micrófono y convierte cada detección
 * de "lluvia" en una señal que ChatScreen traduce en abrir el modo voz.
 */
export class LluviaController {
  private disposers: Array<() => void> = [];
  private resumeTimer: ReturnType<typeof setTimeout> | null = null;
  private navigateToChat: () => void = () => {};

  attach(navigateToChat: () => void): void {
    if (!NativeLluvia) {
      return;
    }
    this.navigateToChat = navigateToChat;

    const emitter = new NativeEventEmitter(NativeLluvia);
    const subs: NativeEventSubscription[] = [
      emitter.addListener('LluviaWake', (event: {score?: number}) =>
        this.onWake(event?.score ?? 1),
      ),
      emitter.addListener('LluviaStopped', () => {
        lluviaStore.setRunning(false);
        lluviaStore.setAlwaysOn(false);
      }),
      AppState.addEventListener('change', state => this.onAppState(state)),
    ];
    this.disposers.push(() => subs.forEach(sub => sub.remove()));

    this.disposers.push(
      reaction(
        () => lluviaStore.alwaysOn,
        on => {
          void (on ? this.enable() : this.disable());
        },
        {fireImmediately: true},
      ),
    );
    this.disposers.push(
      reaction(
        () => lluviaStore.threshold,
        threshold => NativeLluvia?.setThreshold(threshold),
      ),
    );
    // El modo voz necesita el micrófono: pausamos el detector mientras dure.
    this.disposers.push(
      reaction(
        () => voiceModeStore.isOpen,
        open => {
          this.clearResume();
          if (open) {
            NativeLluvia?.setPaused(true);
          } else {
            this.resumeTimer = setTimeout(
              () => NativeLluvia?.setPaused(false),
              RESUME_DELAY_MS,
            );
          }
        },
      ),
    );
  }

  detach(): void {
    this.clearResume();
    this.disposers.forEach(dispose => dispose());
    this.disposers = [];
  }

  private clearResume(): void {
    if (this.resumeTimer) {
      clearTimeout(this.resumeTimer);
      this.resumeTimer = null;
    }
  }

  async enable(): Promise<void> {
    const native = NativeLluvia;
    if (!native) {
      lluviaStore.setError('El modo siempre activo solo existe en Android.');
      lluviaStore.setAlwaysOn(false);
      return;
    }
    try {
      const mic = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
      );
      if (mic !== PermissionsAndroid.RESULTS.GRANTED) {
        lluviaStore.setError('Falta el permiso del micrófono.');
        lluviaStore.setAlwaysOn(false);
        return;
      }
      if (Platform.OS === 'android' && Number(Platform.Version) >= 33) {
        // Sin este permiso el servicio anda igual, pero no se ve la notificación.
        await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
        );
      }
      const modelPath = await native.installBundledModel();
      if (!modelPath) {
        lluviaStore.setError(
          'Este APK no trae el modelo de la palabra de activación.',
        );
        lluviaStore.setAlwaysOn(false);
        return;
      }
      await native.start({
        modelPath,
        threshold: lluviaStore.threshold,
        ...COPY,
      });
      native.setAppActive(AppState.currentState === 'active');
      native.setPaused(voiceModeStore.isOpen);
      setLluviaAlwaysOn(true);
      lluviaStore.setRunning(true);
      lluviaStore.setError(null);
    } catch (err) {
      console.warn('[lluvia] no pude arrancar el servicio:', err);
      lluviaStore.setError(
        err instanceof Error ? err.message : 'No pude arrancar el servicio.',
      );
      lluviaStore.setRunning(false);
      lluviaStore.setAlwaysOn(false);
    }
  }

  async disable(): Promise<void> {
    setLluviaAlwaysOn(false);
    lluviaStore.setRunning(false);
    try {
      if (NativeLluvia && (await NativeLluvia.isRunning())) {
        NativeLluvia.stop();
      }
    } catch (err) {
      console.warn('[lluvia] no pude frenar el servicio:', err);
    }
  }

  private onAppState(state: AppStateStatus): void {
    NativeLluvia?.setAppActive(state === 'active');
    if (state === 'active' && lluviaStore.alwaysOn) {
      // Si "lluvia" saltó con la app en segundo plano, lo atendemos al volver.
      void NativeLluvia?.consumePendingWake().then(pending => {
        if (pending) {
          this.fireWake(1);
        }
      });
    }
  }

  private onWake(score: number): void {
    if (voiceModeStore.isOpen) {
      return;
    }
    if (AppState.currentState !== 'active') {
      // Queda pendiente en nativo; se atiende cuando la app vuelve al frente.
      return;
    }
    void NativeLluvia?.consumePendingWake();
    this.fireWake(score);
  }

  private waking = false;

  private fireWake(score: number): void {
    if (this.waking || voiceModeStore.isOpen) {
      return;
    }
    this.waking = true;
    void this.runWake(score).finally(() => {
      this.waking = false;
    });
  }

  private async runWake(score: number): Promise<void> {
    await this.ensureLightModel();
    if (voiceModeStore.isOpen) {
      return;
    }
    this.navigateToChat();
    setTimeout(() => lluviaStore.signalWake(score), NAVIGATE_SETTLE_MS);
  }

  /** Si el usuario puso un «modelo liviano», lo carga antes de hablar. */
  private async ensureLightModel(): Promise<void> {
    const id = lluviaModelsStore.idFor('light');
    if (!id || modelStore.activeModelId === id) {
      return;
    }
    const model = modelStore.models.find(m => m.id === id);
    if (!model || (!model.isDownloaded && model.origin !== ModelOrigin.REMOTE)) {
      return;
    }
    try {
      await modelStore.selectModel(model);
    } catch (err) {
      console.warn('[lluvia] no pude cargar el modelo liviano:', err);
    }
  }
}
