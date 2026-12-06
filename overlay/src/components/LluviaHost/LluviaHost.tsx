import {useEffect, useRef} from 'react';

import {useNavigation} from '@react-navigation/native';

import {LluviaController} from '../../services/lluvia/LluviaController';
import {ROUTES} from '../../utils/navigationConstants';

/**
 * Se monta una sola vez dentro del NavigationContainer (ver App.tsx) y
 * mantiene vivo el controlador del modo "siempre activo". No dibuja nada.
 */
export const LluviaHost = () => {
  const navigation = useNavigation<any>();
  const navigationRef = useRef(navigation);
  navigationRef.current = navigation;

  useEffect(() => {
    const controller = new LluviaController();
    controller.attach(() => {
      try {
        navigationRef.current.navigate(ROUTES.CHAT);
      } catch (err) {
        console.warn('[lluvia] no pude ir al chat:', err);
      }
    });
    return () => controller.detach();
  }, []);

  return null;
};

export default LluviaHost;
