package com.pocketpal.lluvia

import ai.onnxruntime.OnnxJavaType
import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import ai.onnxruntime.TensorInfo
import java.nio.FloatBuffer
import java.nio.LongBuffer

/**
 * Detector de palabra de activación (modelos de livekit-wakeword, formato ONNX
 * "streaming"). Entrada: `chunk` (1x1280 floats = 80 ms a 16 kHz) más tensores
 * de estado; salida: `score` más el estado nuevo (`<nombre>_out`).
 * Corre 100 % en nativo con 1 hilo para gastar poca CPU y batería.
 */
class WakeEngine(modelPath: String) : AutoCloseable {

    private class State(
        val name: String,
        val shape: LongArray,
        val isInt64: Boolean,
        var floats: FloatArray?,
        var longs: LongArray?,
    ) {
        fun copy() = State(name, shape, isInt64, floats?.copyOf(), longs?.copyOf())
    }

    private val env: OrtEnvironment = OrtEnvironment.getEnvironment()
    private val session: OrtSession
    private val outputNames: List<String>
    private var states: List<State>
    private var warmStates: List<State>

    init {
        val options = OrtSession.SessionOptions()
        options.setIntraOpNumThreads(1)
        options.setInterOpNumThreads(1)
        session = env.createSession(modelPath, options)
        outputNames = session.outputNames.toList()

        if (!session.inputNames.contains(CHUNK)) {
            session.close()
            throw IllegalArgumentException("El modelo no es un wake word de livekit (falta la entrada 'chunk').")
        }
        val initial = ArrayList<State>()
        for ((name, node) in session.inputInfo) {
            if (name == CHUNK) continue
            val info = node.info as TensorInfo
            var size = 1L
            for (dim in info.shape) size *= dim
            val int64 = info.type == OnnxJavaType.INT64
            initial.add(
                State(
                    name,
                    info.shape,
                    int64,
                    if (int64) null else FloatArray(size.toInt()),
                    if (int64) LongArray(size.toInt()) else null,
                ),
            )
        }
        states = initial
        warmStates = initial

        // El estado de arranque es el que queda tras 2 s de silencio.
        val silence = FloatArray(FRAME_SAMPLES)
        repeat(WARMUP_FRAMES) { step(silence) }
        warmStates = states.map { it.copy() }
    }

    /** Procesa 80 ms de audio (1280 muestras en [-1, 1]) y devuelve el puntaje 0..1. */
    @Synchronized
    fun step(frame: FloatArray): Float {
        val opened = ArrayList<OnnxTensor>()
        try {
            val inputs = HashMap<String, OnnxTensor>()
            val chunk = OnnxTensor.createTensor(
                env,
                FloatBuffer.wrap(frame),
                longArrayOf(1L, FRAME_SAMPLES.toLong()),
            )
            opened.add(chunk)
            inputs[CHUNK] = chunk
            for (s in states) {
                val tensor = if (s.isInt64) {
                    OnnxTensor.createTensor(env, LongBuffer.wrap(s.longs!!), s.shape)
                } else {
                    OnnxTensor.createTensor(env, FloatBuffer.wrap(s.floats!!), s.shape)
                }
                opened.add(tensor)
                inputs[s.name] = tensor
            }

            var score = 0f
            session.run(inputs).use { result ->
                for ((index, name) in outputNames.withIndex()) {
                    val tensor = result.get(index) as OnnxTensor
                    if (name == SCORE) {
                        score = tensor.floatBuffer.get(0)
                        continue
                    }
                    val base = name.removeSuffix("_out")
                    val state = states.firstOrNull { it.name == base } ?: continue
                    if (state.isInt64) {
                        val buffer = tensor.longBuffer
                        val copy = LongArray(buffer.remaining())
                        buffer.get(copy)
                        state.longs = copy
                    } else {
                        val buffer = tensor.floatBuffer
                        val copy = FloatArray(buffer.remaining())
                        buffer.get(copy)
                        state.floats = copy
                    }
                }
            }
            return score
        } finally {
            for (tensor in opened) tensor.close()
        }
    }

    /** Olvida el audio escuchado (se usa después de una detección o de una pausa). */
    @Synchronized
    fun reset() {
        states = warmStates.map { it.copy() }
    }

    override fun close() {
        session.close()
    }

    companion object {
        const val FRAME_SAMPLES = 1280
        private const val WARMUP_FRAMES = 25
        private const val CHUNK = "chunk"
        private const val SCORE = "score"
    }
}
