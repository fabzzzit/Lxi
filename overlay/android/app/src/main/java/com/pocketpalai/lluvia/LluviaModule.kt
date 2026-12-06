package com.pocketpal.lluvia

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.util.Log
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.WritableMap
import com.facebook.react.module.annotations.ReactModule
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.pocketpal.specs.NativeLluviaSpec
import java.io.File
import java.io.FileNotFoundException
import java.io.FileOutputStream

@ReactModule(name = NativeLluviaSpec.NAME)
class LluviaModule(reactContext: ReactApplicationContext) :
    NativeLluviaSpec(reactContext) {

    init {
        LluviaBus.onWake = { score ->
            val params = Arguments.createMap()
            params.putDouble("score", score.toDouble())
            emit("LluviaWake", params)
        }
        LluviaBus.onStopped = { emit("LluviaStopped", Arguments.createMap()) }
    }

    private fun emit(name: String, params: WritableMap) {
        try {
            reactApplicationContext
                .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                .emit(name, params)
        } catch (e: Exception) {
            Log.w(TAG, "No pude mandar el evento $name a JS", e)
        }
    }

    override fun addListener(eventName: String) = Unit

    override fun removeListeners(count: Double) = Unit

    override fun start(config: ReadableMap, promise: Promise) {
        try {
            val modelPath = config.getString("modelPath")
                ?: throw IllegalArgumentException("Falta la ruta del modelo")
            if (!File(modelPath).exists()) {
                throw IllegalArgumentException("No existe el modelo: $modelPath")
            }
            LluviaBus.threshold = config.getDouble("threshold").toFloat()
            LluviaBus.paused = false
            val context = reactApplicationContext
            val intent = Intent(context, LluviaListenService::class.java)
                .putExtra(LluviaListenService.EXTRA_MODEL, modelPath)
                .putExtra(LluviaListenService.EXTRA_TITLE, config.getString("title").orEmpty())
                .putExtra(LluviaListenService.EXTRA_TEXT, config.getString("text").orEmpty())
                .putExtra(LluviaListenService.EXTRA_STOP_LABEL, config.getString("stopLabel").orEmpty())
                .putExtra(LluviaListenService.EXTRA_CHANNEL, config.getString("channelName").orEmpty())
            ContextCompat.startForegroundService(context, intent)
            promise.resolve(null)
        } catch (e: Exception) {
            promise.reject(START_FAILED, e.message, e)
        }
    }

    override fun stop() {
        val context = reactApplicationContext
        context.stopService(Intent(context, LluviaListenService::class.java))
        LluviaBus.running = false
    }

    override fun isRunning(promise: Promise) {
        promise.resolve(LluviaBus.running)
    }

    override fun setPaused(paused: Boolean) {
        LluviaBus.paused = paused
    }

    override fun setThreshold(threshold: Double) {
        LluviaBus.threshold = threshold.toFloat()
    }

    override fun setAppActive(active: Boolean) {
        LluviaBus.appActive = active
    }

    override fun installBundledModel(promise: Promise) {
        Thread {
            try {
                val dir = File(reactApplicationContext.filesDir, "lluvia")
                dir.mkdirs()
                val dest = File(dir, "wakeword.onnx")
                try {
                    reactApplicationContext.assets.open(ASSET_PATH).use { input ->
                        FileOutputStream(dest).use { output -> input.copyTo(output) }
                    }
                } catch (ignored: FileNotFoundException) {
                    promise.resolve("")
                    return@Thread
                }
                promise.resolve(dest.absolutePath)
            } catch (e: Exception) {
                promise.reject(INSTALL_FAILED, e.message, e)
            }
        }.start()
    }

    override fun consumePendingWake(promise: Promise) {
        val pending = LluviaBus.pendingWake
        LluviaBus.pendingWake = false
        promise.resolve(pending)
    }

    override fun canDrawOverlays(promise: Promise) {
        val allowed = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            Settings.canDrawOverlays(reactApplicationContext)
        } else {
            true
        }
        promise.resolve(allowed)
    }

    override fun openOverlaySettings() {
        val context = reactApplicationContext
        val intent = Intent(
            Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
            Uri.parse("package:${context.packageName}"),
        ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        try {
            context.startActivity(intent)
        } catch (e: Exception) {
            Log.w(TAG, "No pude abrir los ajustes de superposición", e)
        }
    }

    override fun invalidate() {
        LluviaBus.onWake = null
        LluviaBus.onStopped = null
        super.invalidate()
    }

    companion object {
        private const val TAG = "LluviaModule"
        private const val START_FAILED = "lluvia_start_failed"
        private const val INSTALL_FAILED = "lluvia_install_failed"
        private const val ASSET_PATH = "lluvia/wakeword.onnx"
    }
}
