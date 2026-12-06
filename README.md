# Lluvia — etapa 1: palabra de activación «lluvia» + APK compilado en GitHub

Lluvia es un fork de **PocketPal AI 1.24.0** (MIT). Esta primera etapa agrega:

- **Modo «siempre activo»**: un servicio nativo de Android escucha el micrófono con un detector
  chiquito (7 MB, 1 hilo de CPU) y, cuando decís «lluvia», abre el **modo voz** de PocketPal
  (Whisper → modelo de lenguaje → voz).
- Se pausa solo mientras hablás con la IA y vuelve a escuchar cuando termina.
- El modelo de lenguaje **no se descarga de la memoria** al pasar a segundo plano mientras el modo
  siempre activo esté encendido.
- **Lluvia · mis modelos** (en Ajustes): un lugar para poner un modelo en cada rol —liviano,
  razonamiento, programación y cámara— tocando *Poner modelo*. Al llamar a Lluvia se carga el
  liviano; los otros los cargás con *Cargar ahora*. (El router que elige solo según la pregunta
  es la próxima etapa.)
- App instalable **al lado** de PocketPal (otro id: `com.lluvia.app`), solo para ARM de 64 bits
  (más liviana y rápida de compilar).

Todo se compila y se entrena **en servidores gratis**: no hace falta Android Studio ni usar tu PC.

---

## 1. Subir esto a GitHub

1. Creá una cuenta en https://github.com y un repositorio nuevo (por ejemplo `lluvia`).
   *Público* tiene minutos de compilación ilimitados; *privado* tiene un cupo mensual limitado.
   Este repo no tiene datos personales ni secretos.
2. Subí **todo el contenido de esta carpeta** (botón *Add file → Upload files*).
   Si tu navegador no deja subir la carpeta oculta `.github`, creá el archivo a mano:
   *Add file → Create new file*, nombre `.github/workflows/build-apk.yml`, y pegá el contenido
   del archivo que viene en este zip.

## 2. Compilar el APK

1. Pestaña **Actions** → si pide habilitar workflows, aceptá.
2. **Compilar Lluvia (APK)** → **Run workflow** → dejá los valores por defecto → **Run workflow**.
3. Esperá (la primera vez puede tardar bastante, entre 30 y 90 minutos).
4. Cuando termine, en la página principal del repo entrá a **Releases** y bajá `Lluvia.apk` desde
   el celu. Instalalo (Android te va a pedir permitir instalar apps de esta fuente).

**Si el build falla:** abrí la ejecución en *Actions*, bajá el archivo `gradle-build-log` (abajo,
en *Artifacts*) o copiá las últimas ~60 líneas del paso rojo y pasámelas. Es esperable que la primera
compilación necesite uno o dos arreglos: el código nativo está escrito pero **todavía no se compiló
ni se probó en un celular**.

Si dice que no encuentra el tag `v1.24.0`, entrá a la página de *Releases* de PocketPal
(`a-ghorbani/pocketpal-ai`), mirá cómo se llama el tag de la 1.24.0 y ponelo en *upstream_ref*.
**No uses `main`**: los parches están hechos para la 1.24.0 y se niegan a aplicarse si el texto
cambió.

## 3. Primer uso en el celu

1. Abrí Lluvia y descargá un modelo chico (un GGUF de 0.5–1.5B en cuantización Q4 para tus 4 GB).
2. Probá el modo voz con el botón del micrófono del chat (te va a pedir bajar Whisper y una voz;
   en un celu justo de RAM elegí Whisper *base* y la **voz del sistema**). En *Ajustes* poné el idioma
   de reconocimiento en español.
3. *Ajustes* → tarjeta **Lluvia · mis modelos**: descargá tus modelos en la pestaña *Modelos* y
   asignalos a cada rol con *Poner modelo*.
4. *Ajustes* → tarjeta **Lluvia · siempre activo** → encendé el interruptor y aceptá los permisos
   (micrófono, notificaciones).
5. Con el modelo de prueba, decí **«hey livekit»**: tiene que abrirse el modo voz.
6. Opcional: en la misma tarjeta, dale el permiso «mostrar sobre otras apps». Con eso Lluvia se
   abre sola si te escucha con la app en segundo plano; sin eso te llega una notificación para tocar.

## 4. Entrenar «lluvia» (en Google Colab, sin usar tu PC)

El entrenador necesita **una GPU** y **una cuenta de LiveKit Cloud** (genera las voces sintéticas
con su servicio, que gasta cuota). **No se puede hacer en GitHub Actions** (sus máquinas no tienen
GPU), por eso se usa Colab, que es gratis y corre en el navegador.

1. Abrí https://colab.research.google.com → *Archivo → Subir cuaderno* → `colab/entrenar_lluvia.ipynb`.
2. Seguí las instrucciones de la primera celda (GPU, cuenta de LiveKit y 3 secretos).
3. Ejecutá las celdas en orden. Al final se descarga `lluvia.onnx`.
4. Subilo a tu repo como `models/lluvia.onnx` (*Add file → Upload files*).
5. Volvé a correr **Compilar Lluvia (APK)** y listo: ahora responde a «lluvia».

Si el detector salta de más, subí el umbral en la tarjeta de Ajustes; si no te escucha, bajalo.

## 5. Límites conocidos de esta etapa

- **No probado en dispositivo.** Es código nuevo; esperá ajustes.
- En celus de gama baja la batería y los modos de ahorro del fabricante pueden matar el servicio.
  Desactivá la optimización de batería para Lluvia si pasa.
- El modo voz requiere **tener un modelo de lenguaje ya elegido** en el chat; si no hay, no pasa nada.
- Escuchar siempre gasta batería (poco, pero no cero) y muestra una notificación fija: Android la exige.
- Siguen pendientes: router entre varios modelos, modos de personalidad, clima diario, y memoria/RAG
  con Wikipedia y archivos.

## Qué toca cada archivo

| Carpeta | Contenido |
|---|---|
| `overlay/android/.../lluvia/` | Servicio en primer plano, detector ONNX y puente con JS (Kotlin) |
| `overlay/src/` | Controlador, stores, tarjetas de ajustes (siempre activo y modelos por rol) y gancho al modo voz (TypeScript) |
| `tools/apply_lluvia.py` | Aplica el overlay y 10 parches pequeños a PocketPal 1.24.0 (falla si algo no coincide) |
| `.github/workflows/build-apk.yml` | Compila el APK en GitHub |
| `colab/entrenar_lluvia.ipynb` | Entrena la palabra «lluvia» |
| `models/` | Modelo de la palabra de activación |

## Licencias

PocketPal AI: MIT. livekit-wakeword y el modelo `hey_livekit.onnx`: Apache-2.0 (© LiveKit, Inc.).
Mantené esos avisos si publicás el proyecto.
