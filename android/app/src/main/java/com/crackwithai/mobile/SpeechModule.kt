package com.crackwithai.mobile

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.*
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.util.Locale

class SpeechModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext), RecognitionListener, ActivityEventListener {

    private var speechRecognizer: SpeechRecognizer? = null
    private var isListening = false
    private var lastPartialText = ""

    companion object {
        private const val REQ_SPEECH_DIALOG = 44201
    }

    init {
        reactContext.addActivityEventListener(this)
    }

    override fun getName(): String = "SpeechModule"

    private fun sendEvent(eventName: String, params: WritableMap) {
        if (reactContext.hasActiveReactInstance()) {
            reactContext
                .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                ?.emit(eventName, params)
        }
    }

    private fun destroyRecognizer() {
        try {
            speechRecognizer?.cancel()
            speechRecognizer?.destroy()
        } catch (_: Exception) {
        }
        speechRecognizer = null
    }

    @ReactMethod
    fun isRecognitionAvailable(promise: Promise) {
        val available = SpeechRecognizer.isRecognitionAvailable(reactContext) ||
            currentActivity?.packageManager?.resolveActivity(
                Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH),
                0
            ) != null
        promise.resolve(available)
    }

    private fun launchDialogFallback(locale: String): Boolean {
        val activity = currentActivity ?: return false
        return try {
            val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE, if (locale.isNotEmpty()) locale else Locale.getDefault().toLanguageTag())
                putExtra(RecognizerIntent.EXTRA_PROMPT, "Speak your prompt...")
                putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3)
            }
            activity.startActivityForResult(intent, REQ_SPEECH_DIALOG)
            true
        } catch (_: Exception) {
            false
        }
    }

    @ReactMethod
    fun startRecognition(locale: String, promise: Promise) {
        UiThreadUtil.runOnUiThread {
            try {
                if (ContextCompat.checkSelfPermission(
                        reactContext,
                        Manifest.permission.RECORD_AUDIO
                    ) != PackageManager.PERMISSION_GRANTED
                ) {
                    val errorMap = Arguments.createMap().apply {
                        putString("error", "Microphone permission is required for voice input.")
                        putString("code", "PERMISSION_DENIED")
                        putBoolean("final", true)
                    }
                    sendEvent("SpeechRecognition", errorMap)
                    promise.reject("PERMISSION_DENIED", "Microphone permission not granted")
                    return@runOnUiThread
                }

                lastPartialText = ""

                if (!SpeechRecognizer.isRecognitionAvailable(reactContext)) {
                    if (launchDialogFallback(locale)) {
                        isListening = true
                        promise.resolve(true)
                        return@runOnUiThread
                    }
                    val errorMap = Arguments.createMap().apply {
                        putString("error", "Speech recognition service is unavailable on this device.")
                        putString("code", "UNAVAILABLE")
                        putBoolean("final", true)
                    }
                    sendEvent("SpeechRecognition", errorMap)
                    promise.reject("UNAVAILABLE", "Speech recognition not available")
                    return@runOnUiThread
                }

                destroyRecognizer()
                speechRecognizer = SpeechRecognizer.createSpeechRecognizer(reactContext).apply {
                    setRecognitionListener(this@SpeechModule)
                }

                val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE, if (locale.isNotEmpty()) locale else Locale.getDefault().toLanguageTag())
                    putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                    putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3)
                    putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 2000L)
                    putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 1500L)
                }

                speechRecognizer?.startListening(intent)
                isListening = true
                promise.resolve(true)
            } catch (e: Exception) {
                isListening = false
                if (launchDialogFallback(locale)) {
                    isListening = true
                    promise.resolve(true)
                    return@runOnUiThread
                }
                val errorMap = Arguments.createMap().apply {
                    putString("error", e.message ?: "Failed to start speech recognition")
                    putString("code", "START_FAILED")
                    putBoolean("final", true)
                }
                sendEvent("SpeechRecognition", errorMap)
                promise.reject("START_FAILED", e.message)
            }
        }
    }

    @ReactMethod
    fun stopRecognition() {
        UiThreadUtil.runOnUiThread {
            try {
                speechRecognizer?.stopListening()
                isListening = false
            } catch (_: Exception) {
            }
        }
    }

    @ReactMethod
    fun cancelRecognition() {
        UiThreadUtil.runOnUiThread {
            destroyRecognizer()
            isListening = false
        }
    }

    override fun onActivityResult(activity: Activity?, requestCode: Int, resultCode: Int, data: Intent?) {
        if (requestCode != REQ_SPEECH_DIALOG) return
        isListening = false
        if (resultCode == Activity.RESULT_OK && data != null) {
            val matches = data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)
            val text = matches?.firstOrNull().orEmpty()
            val map = Arguments.createMap().apply {
                putString("text", text)
                putBoolean("final", true)
            }
            sendEvent("SpeechRecognition", map)
        } else {
            val map = Arguments.createMap().apply {
                putString("text", "")
                putBoolean("final", true)
            }
            sendEvent("SpeechRecognition", map)
        }
    }

    override fun onNewIntent(intent: Intent?) {}

    override fun onReadyForSpeech(params: Bundle?) {}
    override fun onBeginningOfSpeech() {}
    override fun onRmsChanged(rmsdB: Float) {}
    override fun onBufferReceived(buffer: ByteArray?) {}
    override fun onEndOfSpeech() {
        isListening = false
    }

    override fun onError(error: Int) {
        isListening = false
        if (lastPartialText.isNotEmpty() &&
            (error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT)
        ) {
            val map = Arguments.createMap().apply {
                putString("text", lastPartialText)
                putBoolean("final", true)
            }
            sendEvent("SpeechRecognition", map)
            return
        }

        val message = when (error) {
            SpeechRecognizer.ERROR_AUDIO -> "Audio recording error"
            SpeechRecognizer.ERROR_CLIENT -> "Client recognition error"
            SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "Microphone permission required"
            SpeechRecognizer.ERROR_NETWORK -> "Network error during speech recognition"
            SpeechRecognizer.ERROR_NETWORK_TIMEOUT -> "Network timeout"
            SpeechRecognizer.ERROR_NO_MATCH -> "No speech detected. Try speaking closer to the mic."
            SpeechRecognizer.ERROR_RECOGNIZER_BUSY -> "Speech recognizer is busy"
            SpeechRecognizer.ERROR_SERVER -> "Server error"
            SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "No speech input detected"
            else -> "Speech recognition error ($error)"
        }
        val map = Arguments.createMap().apply {
            putString("error", message)
            putString("code", "ERROR_$error")
            putBoolean("final", true)
        }
        sendEvent("SpeechRecognition", map)
    }

    override fun onResults(results: Bundle?) {
        isListening = false
        val matches = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
        val text = if (!matches.isNullOrEmpty()) matches[0] else lastPartialText
        lastPartialText = ""
        val map = Arguments.createMap().apply {
            putString("text", text)
            putBoolean("final", true)
        }
        sendEvent("SpeechRecognition", map)
    }

    override fun onPartialResults(partialResults: Bundle?) {
        val matches = partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
        if (!matches.isNullOrEmpty() && matches[0].isNotBlank()) {
            lastPartialText = matches[0]
            val map = Arguments.createMap().apply {
                putString("text", matches[0])
                putBoolean("final", false)
            }
            sendEvent("SpeechRecognition", map)
        }
    }

    override fun onEvent(eventType: Int, params: Bundle?) {}

    @ReactMethod
    fun addListener(eventName: String) {}

    @ReactMethod
    fun removeListeners(count: Int) {}
}
