package com.pocketpal.lluvia

/**
 * Estado compartido entre el servicio que escucha el micrófono y el módulo
 * que habla con JavaScript. Todo es @Volatile porque lo tocan varios hilos.
 */
object LluviaBus {
    @Volatile var running = false
    @Volatile var paused = false
    @Volatile var appActive = true
    @Volatile var pendingWake = false
    @Volatile var threshold = 0.5f
    @Volatile var onWake: ((Float) -> Unit)? = null
    @Volatile var onStopped: (() -> Unit)? = null
}
