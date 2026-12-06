import {makeAutoObservable} from 'mobx';
import {makePersistable} from 'mobx-persist-store';
import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Estado del modo "siempre activo" de Lluvia (wake word + servicio nativo).
 * Solo `alwaysOn` y `threshold` se guardan en disco.
 */
export class LluviaStore {
  /** El usuario encendió el modo siempre activo. */
  alwaysOn = false;
  /** Umbral del detector: más alto = menos falsas alarmas, pero cuesta más activarlo. */
  threshold = 0.5;

  /** El servicio nativo está escuchando ahora mismo. */
  running = false;
  /** Sube en 1 cada vez que se detecta "lluvia" (ChatScreen reacciona a esto). */
  wakeSignal = 0;
  lastScore = 0;
  lastError: string | null = null;

  constructor() {
    makeAutoObservable(this, {}, {autoBind: true});
    makePersistable(this, {
      name: 'LluviaStore',
      properties: ['alwaysOn', 'threshold'],
      storage: AsyncStorage,
    });
  }

  setAlwaysOn(value: boolean): void {
    this.alwaysOn = value;
    if (!value) {
      this.lastError = null;
    }
  }

  setThreshold(value: number): void {
    this.threshold = Math.min(0.95, Math.max(0.1, value));
  }

  setRunning(value: boolean): void {
    this.running = value;
  }

  setError(message: string | null): void {
    this.lastError = message;
  }

  signalWake(score: number): void {
    this.lastScore = score;
    this.wakeSignal += 1;
  }
}

export const lluviaStore = new LluviaStore();
