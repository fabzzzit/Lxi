#!/usr/bin/env python3
"""
Convierte una copia de PocketPal AI 1.24.0 en Lluvia.

Uso:  python3 apply_lluvia.py <carpeta_de_pocketpal> <carpeta_de_este_repo>

Hace tres cosas:
  1. Copia los archivos nuevos de `overlay/` encima de PocketPal.
  2. Modifica unos pocos archivos existentes (cada cambio busca un texto exacto
     y FALLA si no lo encuentra, para que nunca quede a medias en silencio).
  3. Mete el modelo de la palabra de activación en los assets del APK.
"""
import shutil
import sys
from pathlib import Path

app = Path(sys.argv[1]).resolve()
repo = Path(sys.argv[2]).resolve()
marker = app / ".lluvia_applied"
if marker.exists():
    sys.exit("Esta carpeta ya tiene los parches de Lluvia aplicados (aplicarlos dos veces duplicaría líneas).")


def patch(rel, edits):
    """edits = lista de (texto_viejo, texto_nuevo, veces_esperadas)."""
    path = app / rel
    text = path.read_text(encoding="utf-8")
    for old, new, count in edits:
        found = text.count(old)
        if found != count:
            sys.exit(
                f"ERROR parcheando {rel}: esperaba {count} vez/veces este texto y "
                f"encontré {found}:\n---\n{old}\n---\n"
                "¿Es realmente PocketPal 1.24.0? Revisá la versión de upstream."
            )
        text = text.replace(old, new)
    path.write_text(text, encoding="utf-8")
    print(f"  + {rel}")


print("1) Copiando archivos nuevos…")
shutil.copytree(repo / "overlay", app, dirs_exist_ok=True)

print("2) Parcheando archivos de PocketPal…")

patch("android/app/src/main/AndroidManifest.xml", [
    (
        '    <uses-permission android:name="android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK" />\n',
        '    <uses-permission android:name="android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK" />\n'
        '    <uses-permission android:name="android.permission.FOREGROUND_SERVICE_MICROPHONE" />\n'
        '    <uses-permission android:name="android.permission.SYSTEM_ALERT_WINDOW" />\n',
        1,
    ),
    (
        '        <service\n'
        '            android:name="com.pocketpal.speech.SpeechPlaybackService"\n'
        '            android:foregroundServiceType="mediaPlayback"\n'
        '            android:exported="false" />\n',
        '        <service\n'
        '            android:name="com.pocketpal.speech.SpeechPlaybackService"\n'
        '            android:foregroundServiceType="mediaPlayback"\n'
        '            android:exported="false" />\n'
        '\n'
        '        <service\n'
        '            android:name="com.pocketpal.lluvia.LluviaListenService"\n'
        '            android:foregroundServiceType="microphone"\n'
        '            android:exported="false" />\n',
        1,
    ),
])

patch("android/app/src/main/java/com/pocketpalai/MainApplication.kt", [
    (
        'import com.pocketpal.speech.SpeechPlaybackPackage\n',
        'import com.pocketpal.speech.SpeechPlaybackPackage\nimport com.pocketpal.lluvia.LluviaPackage\n',
        1,
    ),
    (
        '              add(SpeechPlaybackPackage())\n',
        '              add(SpeechPlaybackPackage())\n              add(LluviaPackage())\n',
        1,
    ),
])

patch("android/app/build.gradle", [
    ('applicationId "com.pocketpalai"\n', 'applicationId "com.lluvia.app"\n', 1),
    ('abiFilters "arm64-v8a", "x86_64"', 'abiFilters "arm64-v8a"', 1),
    (
        '    implementation("com.squareup.okhttp3:okhttp:4.12.0")\n',
        '    implementation("com.squareup.okhttp3:okhttp:4.12.0")\n\n'
        '    // Detector de "lluvia" en nativo (la versión real la fija el build.gradle raíz)\n'
        '    implementation "com.microsoft.onnxruntime:onnxruntime-android:latest.integration"\n',
        1,
    ),
])

patch("android/gradle.properties", [
    ("reactNativeArchitectures=arm64-v8a,x86_64", "reactNativeArchitectures=arm64-v8a", 1),
])

patch("android/app/src/main/res/values/strings.xml", [
    ('<string name="app_name">PocketPal</string>', '<string name="app_name">Lluvia</string>', 1),
])

patch("src/store/index.ts", [
    ("export * from './LocalApiServerStore';\n",
     "export * from './LocalApiServerStore';\nexport * from './LluviaStore';\nexport * from './LluviaModelsStore';\n", 1),
])

patch("App.tsx", [
    (
        "import {useDeepLinking} from './src/hooks/useDeepLinking';\n",
        "import {useDeepLinking} from './src/hooks/useDeepLinking';\n"
        "import {LluviaHost} from './src/components/LluviaHost/LluviaHost';\n",
        1,
    ),
    (
        "                <DeepLinkHandler />\n",
        "                <DeepLinkHandler />\n                <LluviaHost />\n",
        1,
    ),
])

patch("src/screens/ChatScreen/ChatScreen.tsx", [
    (
        "import {useChatSession, useVoiceMode} from '../../hooks';\n",
        "import {useChatSession, useVoiceMode} from '../../hooks';\n"
        "import {useLluviaWake} from '../../services/lluvia/useLluviaWake';\n",
        1,
    ),
    (
        "  const {tapCloud, toggleMute, end, dismissSheet} = voiceMode;\n",
        "  const {tapCloud, toggleMute, end, dismissSheet} = voiceMode;\n"
        "  useLluviaWake(voiceMode.requestEntry);\n",
        1,
    ),
])

patch("src/screens/SettingsScreen/SettingsScreen.tsx", [
    (
        "import {LocalApiServerCard} from './LocalApiServerCard';\n",
        "import {LocalApiServerCard} from './LocalApiServerCard';\nimport {LluviaCard} from './LluviaCard';\nimport {LluviaModelsCard} from './LluviaModelsCard';\n",
        1,
    ),
    (
        "          <LocalApiServerCard />\n",
        "          <LluviaCard />\n\n          <LluviaModelsCard />\n\n          <LocalApiServerCard />\n",
        1,
    ),
])

patch("src/store/ModelStore.ts", [
    (
        "import {ContextParams, LlamaContext, initLlama} from 'llama.rn';\n",
        "import {ContextParams, LlamaContext, initLlama} from 'llama.rn';\n"
        "import {isLluviaAlwaysOn} from '../services/lluvia/alwaysOnFlag';\n",
        1,
    ),
    (
        "        this.isAutoReleaseEnabled &&\n        this.activeModelId &&\n",
        "        this.isAutoReleaseEnabled &&\n        !isLluviaAlwaysOn() &&\n        this.activeModelId &&\n",
        2,
    ),
])

print("3) Modelo de la palabra de activación…")
models = repo / "models"
chosen = None
for name in ("lluvia.onnx", "hey_livekit.onnx"):
    if (models / name).exists():
        chosen = models / name
        break
if chosen is None:
    sys.exit("ERROR: no hay ningún .onnx en la carpeta models/ (poné lluvia.onnx o dejá hey_livekit.onnx)")
assets = app / "android/app/src/main/assets/lluvia"
assets.mkdir(parents=True, exist_ok=True)
shutil.copyfile(chosen, assets / "wakeword.onnx")
print(f"  + usando {chosen.name}  ->  assets/lluvia/wakeword.onnx")
if chosen.name != "lluvia.onnx":
    print('  ! OJO: es el modelo de PRUEBA ("hey livekit"). Entrená "lluvia" y subí models/lluvia.onnx.')

marker.write_text("ok")
print("Listo.")
