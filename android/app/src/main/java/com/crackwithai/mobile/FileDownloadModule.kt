package com.crackwithai.mobile

import android.content.ContentValues
import android.media.MediaScannerConnection
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.io.File

class FileDownloadModule(reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "FileDownload"

    @ReactMethod
    fun saveToDownloads(fileName: String, content: String, mimeType: String, promise: Promise) {
        try {
            val safeName = fileName.replace(Regex("[^a-zA-Z0-9._-]"), "_").ifBlank { "crackwithai_code.txt" }
            val result = Arguments.createMap()

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val resolver = reactApplicationContext.contentResolver
                val values = ContentValues().apply {
                    put(MediaStore.MediaColumns.DISPLAY_NAME, safeName)
                    put(MediaStore.MediaColumns.MIME_TYPE, mimeType.ifBlank { "text/plain" })
                    put(MediaStore.MediaColumns.RELATIVE_PATH, "${Environment.DIRECTORY_DOWNLOADS}/CrackWithAI")
                    put(MediaStore.MediaColumns.IS_PENDING, 1)
                }

                val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                    ?: throw IllegalStateException("Could not create file in Downloads")

                resolver.openOutputStream(uri)?.use { stream ->
                    stream.write(content.toByteArray(Charsets.UTF_8))
                    stream.flush()
                } ?: throw IllegalStateException("Could not open Downloads output stream")

                values.clear()
                values.put(MediaStore.MediaColumns.IS_PENDING, 0)
                resolver.update(uri, values, null, null)

                result.putBoolean("success", true)
                result.putString("fileName", safeName)
                result.putString("path", "Downloads/CrackWithAI/$safeName")
                result.putString("uri", uri.toString())
                promise.resolve(result)
            } else {
                val downloadsDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)
                val appDir = File(downloadsDir, "CrackWithAI").apply { if (!exists()) mkdirs() }
                val targetFile = File(appDir, safeName)
                targetFile.writeText(content, Charsets.UTF_8)
                MediaScannerConnection.scanFile(
                    reactApplicationContext,
                    arrayOf(targetFile.absolutePath),
                    arrayOf(mimeType.ifBlank { "text/plain" }),
                    null
                )
                result.putBoolean("success", true)
                result.putString("fileName", safeName)
                result.putString("path", targetFile.absolutePath)
                result.putString("uri", targetFile.toURI().toString())
                promise.resolve(result)
            }
        } catch (e: Exception) {
            promise.reject("FILE_SAVE_FAILED", e.message ?: "Failed to save file", e)
        }
    }
}
