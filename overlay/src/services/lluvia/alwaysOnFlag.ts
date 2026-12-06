/**
 * Bandera simple (sin dependencias) para que ModelStore sepa si el modo
 * "siempre activo" está encendido y NO libere el modelo al pasar a segundo plano.
 */
let alwaysOn = false;

export const setLluviaAlwaysOn = (value: boolean): void => {
  alwaysOn = value;
};

export const isLluviaAlwaysOn = (): boolean => alwaysOn;
