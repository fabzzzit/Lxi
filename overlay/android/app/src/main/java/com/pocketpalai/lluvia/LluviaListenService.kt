package com.pocketpal.lluvia

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.os.Build
import android.os.IBinder
import android.os.Process
import android.os.SystemClock
import android.provider.Settings
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import com.pocketpal.R

/**
 * Servicio en primer plano (tipo micrófono) que escucha la palabra "lluvia"
 * con el detector nativo. Mientras la app usa el micrófono (modo voz) JS lo
 * pausa con [LluviaBus.paused] y el servicio suelta el micrófono.
 */
class LluviaListenService : Service() {

    @Volatile private var worker: Thread? = null
    @Volatile private var stopRequested = false

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            stopListening()
            LluviaBus.onStopped?.invoke()
            stopSelf()
            return START_NOT_STICKY
        }
        val modelPath = intent?.getStringExtra(EXTRA_MODEL)
        if (modelPath == null) {
            stopSelf()
            return START_NOT_STICKY
        }
        val title = intent.getStringExtra(EXTRA_TITLE).orEmpty()
        val text = intent.getStringExtra(EXTRA_TEXT).orEmpty()
        val stopLabel = intent.getStringExtra(EXTRA_STOP_LABEL).orEmpty()
        val channelName = intent.getStringExtra(EXTRA_CHANNEL).orEmpty()

        try {
            ServiceCompat.startForeground(
                this,
                NOTIFICATION_ID,
                listeningNotification(title, text, stopLabel, channelName),
                ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE,
            )
        } catch (e: Exception) {
            Log.w(TAG, "startForeground refused", e)
            LluviaBus.running = false
            LluviaBus.onStopped?.invoke()
            stopSelf()
            return START_NOT_STICKY
        }
        startWorker(modelPath)
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        stopListening()
        LluviaBus.running = false
        super.onDestroy()
    }

    private fun startWorker(modelPath: String) {
        stopListening()
        stopRequested = false
        val thread = Thread({ runLoop(modelPath) }, "lluvia-wake")
        worker = thread
        thread.start()
    }

    private fun stopListening() {
        stopRequested = true
        val thread = worker
        worker = null
        if (thread != null && thread !== Thread.currentThread()) {
            try {
                thread.join(1500)
            } catch (ignored: InterruptedException) {
            }
        }
    }

    private fun createRecord(): AudioRecord {
        val minBuffer = AudioRecord.getMinBufferSize(
            SAMPLE_RATE,
            AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT,
        )
        val bufferBytes = maxOf(minBuffer, WakeEngine.FRAME_SAMPLES * 2 * 4)
        val record = AudioRecord(
            MediaRecorder.AudioSource.MIC,
            SAMPLE_RATE,
            AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT,
            bufferBytes,
        )
        if (record.state != AudioRecord.STATE_INITIALIZED) {
            record.release()
            throw IllegalStateException("No pude abrir el micrófono")
        }
        return record
    }

    private fun runLoop(modelPath: String) {
        Process.setThreadPriority(Process.THREAD_PRIORITY_URGENT_AUDIO)
        var engine: WakeEngine? = null
        var record: AudioRecord? = null
        try {
            engine = WakeEngine(modelPath)
            LluviaBus.running = true
            val shorts = ShortArray(WakeEngine.FRAME_SAMPLES)
            val floats = FloatArray(WakeEngine.FRAME_SAMPLES)
            var lastWakeMs = 0L

            while (!stopRequested) {
                if (LluviaBus.paused) {
                    // El modo voz necesita el micrófono: lo soltamos del todo.
                    if (record != null) {
                        record.release()
                        record = null
                        engine.reset()
                    }
                    Thread.sleep(100)
                    continue
                }
                if (record == null) {
                    record = createRecord()
                    record.startRecording()
                }

                var filled = 0
                while (filled < shorts.size && !stopRequested && !LluviaBus.paused) {
                    val read = record.read(shorts, filled, shorts.size - filled)
                    if (read < 0) {
                        throw IllegalStateException("Error leyendo el micrófono ($read)")
                    }
                    filled += read
                }
                if (filled < shorts.size) continue

                for (i in shorts.indices) floats[i] = shorts[i] / 32768f
                val score = engine.step(floats)
                if (score >= LluviaBus.threshold) {
                    val now = SystemClock.elapsedRealtime()
                    if (now - lastWakeMs >= DEBOUNCE_MS) {
                        lastWakeMs = now
                        engine.reset()
                        handleWake(score)
                    }
                }
            }
        } catch (ignored: InterruptedException) {
            // Cierre normal.
        } catch (e: Throwable) {
            Log.e(TAG, "El detector se detuvo por un error", e)
        } finally {
            try {
                record?.release()
            } catch (ignored: Exception) {
            }
            try {
                engine?.close()
            } catch (ignored: Exception) {
            }
            LluviaBus.running = false
            if (!stopRequested) {
                // Se cayó solo: avisamos a JS y cerramos el servicio.
                LluviaBus.onStopped?.invoke()
                stopSelf()
            }
        }
    }

    private fun handleWake(score: Float) {
        LluviaBus.pendingWake = true
        LluviaBus.onWake?.invoke(score)
        if (!LluviaBus.appActive) {
            if (!tryLaunchApp()) {
                notifyWake()
            }
        }
    }

    /** Con el permiso «mostrar sobre otras apps» Android deja abrir la app desde segundo plano. */
    private fun tryLaunchApp(): Boolean {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(this)) {
            return false
        }
        val launch = packageManager.getLaunchIntentForPackage(packageName) ?: return false
        launch.addFlags(
            Intent.FLAG_ACTIVITY_NEW_TASK or
                Intent.FLAG_ACTIVITY_REORDER_TO_FRONT or
                Intent.FLAG_ACTIVITY_SINGLE_TOP,
        )
        return try {
            startActivity(launch)
            true
        } catch (e: Exception) {
            Log.w(TAG, "No pude abrir la app desde segundo plano", e)
            false
        }
    }

    private fun notifyWake() {
        val manager = getSystemService(NotificationManager::class.java)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            manager.createNotificationChannel(
                NotificationChannel(WAKE_CHANNEL_ID, "Lluvia te escuchó", NotificationManager.IMPORTANCE_HIGH),
            )
        }
        val launch = packageManager.getLaunchIntentForPackage(packageName)?.let {
            PendingIntent.getActivity(this, 2, it, PendingIntent.FLAG_IMMUTABLE)
        }
        val notification = NotificationCompat.Builder(this, WAKE_CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setContentTitle(getString(R.string.app_name))
            .setContentText("Te escuché. Tocá para hablar.")
            .setContentIntent(launch)
            .setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .build()
        try {
            manager.notify(WAKE_NOTIFICATION_ID, notification)
        } catch (e: Exception) {
            Log.w(TAG, "No pude mostrar la notificación", e)
        }
    }

    private fun listeningNotification(
        title: String,
        text: String,
        stopLabel: String,
        channelName: String,
    ): Notification {
        val appName = getString(R.string.app_name)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            getSystemService(NotificationManager::class.java).createNotificationChannel(
                NotificationChannel(
                    CHANNEL_ID,
                    channelName.ifBlank { appName },
                    NotificationManager.IMPORTANCE_LOW,
                ),
            )
        }
        val openApp = packageManager.getLaunchIntentForPackage(packageName)?.let {
            PendingIntent.getActivity(this, 0, it, PendingIntent.FLAG_IMMUTABLE)
        }
        val stop = PendingIntent.getService(
            this,
            1,
            Intent(this, LluviaListenService::class.java).setAction(ACTION_STOP),
            PendingIntent.FLAG_IMMUTABLE,
        )
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setContentTitle(title.ifBlank { appName })
            .setContentText(text)
            .setContentIntent(openApp)
            .addAction(
                android.R.drawable.ic_menu_close_clear_cancel,
                stopLabel.ifBlank { getString(android.R.string.cancel) },
                stop,
            )
            .setOngoing(true)
            .setSilent(true)
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .build()
    }

    companion object {
        private const val TAG = "LluviaListenService"
        private const val CHANNEL_ID = "lluvia_listening"
        private const val WAKE_CHANNEL_ID = "lluvia_wake"
        private const val NOTIFICATION_ID = 4201
        private const val WAKE_NOTIFICATION_ID = 4202
        private const val SAMPLE_RATE = 16000
        private const val DEBOUNCE_MS = 2500L

        const val ACTION_STOP = "com.pocketpal.lluvia.STOP"
        const val EXTRA_MODEL = "model"
        const val EXTRA_TITLE = "title"
        const val EXTRA_TEXT = "text"
        const val EXTRA_STOP_LABEL = "stopLabel"
        const val EXTRA_CHANNEL = "channel"
    }
}
