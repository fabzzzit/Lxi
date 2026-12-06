import React, {useCallback, useEffect, useState} from 'react';
import {AppState, StyleSheet, View} from 'react-native';

import {observer} from 'mobx-react-lite';
import {Button, Card, Switch, Text} from 'react-native-paper';

import {useTheme} from '../../hooks';
import NativeLluvia from '../../specs/NativeLluvia';
import {lluviaStore} from '../../store/LluviaStore';

/** Tarjeta de Ajustes para el modo "siempre activo" (decir "lluvia" para hablar). */
export const LluviaCard: React.FC = observer(() => {
  const theme = useTheme();
  const [canOverlay, setCanOverlay] = useState<boolean | null>(null);

  const refreshOverlay = useCallback(() => {
    NativeLluvia?.canDrawOverlays()
      .then(setCanOverlay)
      .catch(() => setCanOverlay(null));
  }, []);

  useEffect(() => {
    refreshOverlay();
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') {
        refreshOverlay();
      }
    });
    return () => sub.remove();
  }, [refreshOverlay]);

  if (!NativeLluvia) {
    return null;
  }

  const status = lluviaStore.running
    ? 'Escuchando…'
    : lluviaStore.alwaysOn
    ? 'Arrancando…'
    : 'Apagado';

  return (
    <Card style={styles.card}>
      <Card.Content>
        <View style={styles.row}>
          <View style={styles.rowText}>
            <Text variant="titleMedium">Lluvia · siempre activo</Text>
            <Text style={{color: theme.colors.onSurfaceVariant}}>
              Decí «lluvia» para empezar a hablar. {status}
            </Text>
          </View>
          <Switch
            value={lluviaStore.alwaysOn}
            onValueChange={value => lluviaStore.setAlwaysOn(value)}
          />
        </View>

        {lluviaStore.lastError ? (
          <Text style={[styles.gap, {color: theme.colors.error}]}>
            {lluviaStore.lastError}
          </Text>
        ) : null}

        <View style={[styles.row, styles.gap]}>
          <View style={styles.rowText}>
            <Text>Sensibilidad (umbral {lluviaStore.threshold.toFixed(2)})</Text>
            <Text
              variant="bodySmall"
              style={{color: theme.colors.onSurfaceVariant}}>
              Más alto = menos falsas alarmas, pero cuesta más activarla.
            </Text>
          </View>
          <Button
            compact
            mode="outlined"
            onPress={() =>
              lluviaStore.setThreshold(
                Math.round((lluviaStore.threshold - 0.05) * 100) / 100,
              )
            }>
            −
          </Button>
          <Button
            compact
            mode="outlined"
            onPress={() =>
              lluviaStore.setThreshold(
                Math.round((lluviaStore.threshold + 0.05) * 100) / 100,
              )
            }>
            +
          </Button>
        </View>

        <View style={styles.gap}>
          <Text>
            Abrir Lluvia sola desde segundo plano:{' '}
            {canOverlay === null ? '—' : canOverlay ? 'permitido' : 'no permitido'}
          </Text>
          {canOverlay === false ? (
            <Button
              mode="text"
              compact
              onPress={() => NativeLluvia?.openOverlaySettings()}>
              Dar permiso «mostrar sobre otras apps»
            </Button>
          ) : null}
          <Text
            variant="bodySmall"
            style={{color: theme.colors.onSurfaceVariant}}>
            Sin ese permiso, si decís «lluvia» con la app en segundo plano te
            llega una notificación para tocar.
          </Text>
        </View>
      </Card.Content>
    </Card>
  );
});

const styles = StyleSheet.create({
  card: {marginHorizontal: 16, marginVertical: 8},
  row: {flexDirection: 'row', alignItems: 'center', gap: 8},
  rowText: {flex: 1},
  gap: {marginTop: 12},
});
