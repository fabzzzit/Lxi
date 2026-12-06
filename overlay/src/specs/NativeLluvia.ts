import type {TurboModule} from 'react-native';
import {Platform, TurboModuleRegistry} from 'react-native';

export interface LluviaStartConfig {
  /** Ruta absoluta del modelo .onnx del wake word. */
  modelPath: string;
  /** Umbral de detección (0.1 a 0.95). */
  threshold: number;
  /** Textos de la notificación fija del servicio. */
  title: string;
  text: string;
  stopLabel: string;
  channelName: string;
}

export interface Spec extends TurboModule {
  addListener(eventName: string): void;
  removeListeners(count: number): void;

  /** Arranca el servicio en primer plano que escucha "lluvia". */
  start(config: LluviaStartConfig): Promise<void>;
  stop(): void;
  isRunning(): Promise<boolean>;

  /** Pausa/reanuda el micrófono del servicio (el modo voz lo necesita). */
  setPaused(paused: boolean): void;
  setThreshold(threshold: number): void;
  /** La app avisa si está en primer plano (para saber si hay que traerla al frente). */
  setAppActive(active: boolean): void;

  /**
   * Copia el modelo que viene dentro del APK a la carpeta interna de la app y
   * devuelve su ruta absoluta ('' si este APK no trae modelo).
   */
  installBundledModel(): Promise<string>;

  /** true si el wake word saltó mientras la app estaba en segundo plano. */
  consumePendingWake(): Promise<boolean>;

  canDrawOverlays(): Promise<boolean>;
  openOverlaySettings(): void;
}

const NativeLluvia: Spec | null =
  Platform.OS === 'android'
    ? TurboModuleRegistry.getEnforcing<Spec>('LluviaModule')
    : null;

export default NativeLluvia;
