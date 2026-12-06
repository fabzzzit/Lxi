import {useEffect, useRef} from 'react';

import {reaction} from 'mobx';

import type {VoiceEntryActions} from '../../hooks/useVoiceMode';
import {lluviaStore} from '../../store/LluviaStore';

const noop = () => {};

/**
 * Cada vez que Lluvia detecta la palabra de activación, abre el modo voz
 * del chat (el mismo flujo que el botón del micrófono).
 */
export function useLluviaWake(
  requestEntry: (actions: VoiceEntryActions) => Promise<void>,
): void {
  const requestRef = useRef(requestEntry);
  requestRef.current = requestEntry;

  useEffect(
    () =>
      reaction(
        () => lluviaStore.wakeSignal,
        () => {
          void requestRef.current({openModelPicker: noop, focusInput: noop});
        },
      ),
    [],
  );
}
