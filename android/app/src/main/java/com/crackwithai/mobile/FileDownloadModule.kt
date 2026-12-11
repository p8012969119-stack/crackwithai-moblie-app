package com.crackwithai.mobile

import android.content.ContentValues
import android.media.MediaScannerConnection
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.util.Base64
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.WritableMap
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

class FileDownloadModule(reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {

    private val ioExecutor = Executors.newCachedThreadPool()

    override fun getName(): String = "FileDownload"

    private fun saveBytes(
        safeName: String,
        bytes: ByteArray,
        mimeType: String,
        usePicturesDir: Boolean
    ): WritableMap {
        val result = Arguments.createMap()
        val resolvedMime = mimeType.ifBlank { if (usePicturesDir) "image/jpeg" else "text/plain" }
        val baseDirName = if (usePicturesDir) Environment.DIRECTORY_PICTURES else Environment.DIRECTORY_DOWNLOADS

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val resolver = reactApplicationContext.contentResolver
            val collectionUri = if (usePicturesDir) {
                MediaStore.Images.Media.EXTERNAL_CONTENT_URI
            } else {
                MediaStore.Downloads.EXTERNAL_CONTENT_URI
            }
            val values = ContentValues().apply {
                put(MediaStore.MediaColumns.DISPLAY_NAME, safeName)
                put(MediaStore.MediaColumns.MIME_TYPE, resolvedMime)
                put(MediaStore.MediaColumns.RELATIVE_PATH, "$baseDirName/CrackWithAI")
                put(MediaStore.MediaColumns.IS_PENDING, 1)
            }

            val uri = resolver.insert(collectionUri, values)
                ?: throw IllegalStateException("Could not create destination media entry")

            resolver.openOutputStream(uri)?.use { stream ->
                stream.write(bytes)
                stream.flush()
            } ?: throw IllegalStateException("Could not open output stream")

            values.clear()
            values.put(MediaStore.MediaColumns.IS_PENDING, 0)
            resolver.update(uri, values, null, null)

            result.putBoolean("success", true)
            result.putString("fileName", safeName)
            result.putString("path", "$baseDirName/CrackWithAI/$safeName")
            result.putString("uri", uri.toString())
            return result
        }

        val rootDir = Environment.getExternalStoragePublicDirectory(baseDirName)
        val appDir = File(rootDir, "CrackWithAI").apply { if (!exists()) mkdirs() }
        val targetFile = File(appDir, safeName)
        targetFile.writeBytes(bytes)
        MediaScannerConnection.scanFile(
            reactApplicationContext,
            arrayOf(targetFile.absolutePath),
            arrayOf(resolvedMime),
            null
        )

        result.putBoolean("success", true)
        result.putString("fileName", safeName)
        result.putString("path", targetFile.absolutePath)
        result.putString("uri", targetFile.toURI().toString())
        return result
    }

    @ReactMethod
    fun saveToDownloads(fileName: String, content: String, mimeType: String, promise: Promise) {
        try {
            val safeName = fileName.replace(Regex("[^a-zA-Z0-9._-]"), "_").ifBlank { "crackwithai_code.txt" }
            val result = saveBytes(safeName, content.toByteArray(Charsets.UTF_8), mimeType, false)
            promise.resolve(result)
        } catch (e: Exception) {
            promise.reject("FILE_SAVE_FAILED", e.message ?: "Failed to save file", e)
        }
    }

    @ReactMethod
    fun saveImageToDownloads(sourceUrl: String, fileName: String, mimeType: String, promise: Promise) {
        ioExecutor.execute {
            try {
                val safeName = fileName.replace(Regex("[^a-zA-Z0-9._-]"), "_").ifBlank { "crackwithai_art.jpg" }
                val bytes: ByteArray = if (sourceUrl.startsWith("data:", ignoreCase = true) && sourceUrl.contains("base64,")) {
                    val b64Part = sourceUrl.substringAfter("base64,")
                    Base64.decode(b64Part, Base64.DEFAULT)
                } else {
                    val conn = (URL(sourceUrl).openConnection() as HttpURLConnection).apply {
                        connectTimeout = 15000
                        readTimeout = 25000
                        instanceFollowRedirects = true
                    }
                    try {
                        val status = conn.responseCode
                        if (status !in 200..299) {
                            throw IllegalStateException("Image download returned HTTP $status")
                        }
                        conn.inputStream.use { it.readBytes() }
                    } finally {
                        conn.disconnect()
                    }
                }

                if (bytes.isEmpty()) {
                    throw IllegalStateException("Downloaded image is empty")
                }

                val result = saveBytes(safeName, bytes, mimeType, true)
                promise.resolve(result)
            } catch (e: Exception) {
                promise.reject("IMAGE_SAVE_FAILED", e.message ?: "Failed to save image", e)
            }
        }
    }
}
