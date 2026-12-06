import {makeAutoObservable} from 'mobx';
import {makePersistable} from 'mobx-persist-store';
import AsyncStorage from '@react-native-async-storage/async-storage';

/** Roles en los que el usuario puede poner un modelo. */
export type LluviaRole = 'light' | 'reasoning' | 'coding' | 'vision';

export const LLUVIA_ROLES: Array<{
  role: LluviaRole;
  label: string;
  hint: string;
}> = [
  {
    role: 'light',
    label: 'Modelo liviano',
    hint: 'Para charlar y comandos rápidos. Es el que carga Lluvia cuando la llamás.',
  },
  {
    role: 'reasoning',
    label: 'Modelo de razonamiento',
    hint: 'Para preguntas difíciles y explicaciones.',
  },
  {
    role: 'coding',
    label: 'Modelo de programación',
    hint: 'Para escribir y revisar código.',
  },
  {
    role: 'vision',
    label: 'Modelo de cámara',
    hint: 'Para mirar fotos y cámara (tiene que soportar imágenes).',
  },
];

/** Qué modelo (id de ModelStore) usa cada rol. Se guarda en disco. */
export class LluviaModelsStore {
  assignments: Partial<Record<LluviaRole, string>> = {};

  constructor() {
    makeAutoObservable(this, {}, {autoBind: true});
    makePersistable(this, {
      name: 'LluviaModelsStore',
      properties: ['assignments'],
      storage: AsyncStorage,
    });
  }

  assign(role: LluviaRole, modelId: string | undefined): void {
    const next = {...this.assignments};
    if (modelId) {
      next[role] = modelId;
    } else {
      delete next[role];
    }
    this.assignments = next;
  }

  idFor(role: LluviaRole): string | undefined {
    return this.assignments[role];
  }
}

export const lluviaModelsStore = new LluviaModelsStore();
