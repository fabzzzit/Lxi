import React, {useState} from 'react';
import {ScrollView, StyleSheet, View} from 'react-native';

import {observer} from 'mobx-react-lite';
import {
  Button,
  Card,
  Dialog,
  List,
  Portal,
  Text,
} from 'react-native-paper';

import {useTheme} from '../../hooks';
import {modelStore} from '../../store';
import {
  LLUVIA_ROLES,
  lluviaModelsStore,
  type LluviaRole,
} from '../../store/LluviaModelsStore';
import {ModelOrigin, type Model} from '../../utils/types';

const gigabytes = (bytes: number) =>
  bytes > 0 ? `${(bytes / 1e9).toFixed(2)} GB` : 'tamaño desconocido';

/** Modelos que se pueden usar ya mismo (descargados o remotos). */
const usableModels = (): Model[] =>
  modelStore.models.filter(
    m => m.isDownloaded || m.origin === ModelOrigin.REMOTE,
  );

/** Tarjeta de Ajustes: poné un modelo en cada rol (liviano, razonamiento, programación, cámara). */
export const LluviaModelsCard: React.FC = observer(() => {
  const theme = useTheme();
  const [pickingRole, setPickingRole] = useState<LluviaRole | null>(null);
  const [loadingRole, setLoadingRole] = useState<LluviaRole | null>(null);

  const candidates = (role: LluviaRole): Model[] => {
    const all = usableModels();
    return role === 'vision' ? all.filter(m => m.supportsMultimodal) : all;
  };

  const loadNow = async (role: LluviaRole) => {
    const id = lluviaModelsStore.idFor(role);
    const model = id ? modelStore.models.find(m => m.id === id) : undefined;
    if (!model) {
      return;
    }
    setLoadingRole(role);
    try {
      await modelStore.selectModel(model);
    } catch (err) {
      console.warn('[lluvia] no pude cargar el modelo:', err);
    } finally {
      setLoadingRole(null);
    }
  };

  const pickerList = pickingRole ? candidates(pickingRole) : [];

  return (
    <Card style={styles.card}>
      <Card.Content>
        <Text variant="titleMedium">Lluvia · mis modelos</Text>
        <Text
          variant="bodySmall"
          style={{color: theme.colors.onSurfaceVariant}}>
          Poné acá qué modelo querés en cada rol. Primero descargalos en la
          pestaña Modelos. Al llamar a Lluvia se carga el liviano; los demás los
          podés cargar con «Cargar ahora».
        </Text>

        {LLUVIA_ROLES.map(({role, label, hint}) => {
          const id = lluviaModelsStore.idFor(role);
          const model = id
            ? modelStore.models.find(m => m.id === id)
            : undefined;
          const isActive = !!id && modelStore.activeModelId === id;
          return (
            <View key={role} style={styles.role}>
              <Text variant="titleSmall">{label}</Text>
              <Text
                variant="bodySmall"
                style={{color: theme.colors.onSurfaceVariant}}>
                {hint}
              </Text>
              <Text style={styles.assigned}>
                {model
                  ? `${model.name}${isActive ? ' (cargado)' : ''}`
                  : id
                  ? 'Modelo no disponible (borrado o sin descargar)'
                  : 'Sin modelo'}
              </Text>
              <View style={styles.buttons}>
                <Button
                  compact
                  mode="outlined"
                  onPress={() => setPickingRole(role)}>
                  {id ? 'Cambiar' : 'Poner modelo'}
                </Button>
                {model && !isActive ? (
                  <Button
                    compact
                    mode="text"
                    loading={loadingRole === role}
                    disabled={loadingRole !== null}
                    onPress={() => loadNow(role)}>
                    Cargar ahora
                  </Button>
                ) : null}
                {id ? (
                  <Button
                    compact
                    mode="text"
                    onPress={() => lluviaModelsStore.assign(role, undefined)}>
                    Quitar
                  </Button>
                ) : null}
              </View>
            </View>
          );
        })}
      </Card.Content>

      <Portal>
        <Dialog
          visible={pickingRole !== null}
          onDismiss={() => setPickingRole(null)}>
          <Dialog.Title>
            {LLUVIA_ROLES.find(r => r.role === pickingRole)?.label ?? ''}
          </Dialog.Title>
          <Dialog.ScrollArea style={styles.scrollArea}>
            <ScrollView>
              {pickerList.length === 0 ? (
                <Text style={styles.empty}>
                  {pickingRole === 'vision'
                    ? 'No tenés modelos con visión descargados.'
                    : 'No tenés modelos descargados todavía. Bajá uno en la pestaña Modelos.'}
                </Text>
              ) : (
                pickerList.map(m => (
                  <List.Item
                    key={m.id}
                    title={m.name}
                    description={gigabytes(m.size)}
                    onPress={() => {
                      if (pickingRole) {
                        lluviaModelsStore.assign(pickingRole, m.id);
                      }
                      setPickingRole(null);
                    }}
                  />
                ))
              )}
            </ScrollView>
          </Dialog.ScrollArea>
          <Dialog.Actions>
            <Button onPress={() => setPickingRole(null)}>Cancelar</Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
    </Card>
  );
});

const styles = StyleSheet.create({
  card: {marginHorizontal: 16, marginVertical: 8},
  role: {marginTop: 16},
  assigned: {marginTop: 4},
  buttons: {flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8},
  scrollArea: {maxHeight: 360, paddingHorizontal: 0},
  empty: {padding: 16},
});
