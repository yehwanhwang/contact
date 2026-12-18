package com.vizney.contact.data

import com.vizney.contact.BuildConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.IOException
import java.util.concurrent.TimeUnit

val json = Json {
    ignoreUnknownKeys = true
    explicitNulls = true
    encodeDefaults = true
    coerceInputValues = true
}

/**
 * 서버의 답 하나를 읽는다: {ok: true, data} 면 data, {ok: false, error: "코드:자세히"} 면 ApiError.
 * 네트워크와 떨어뜨려 단위 테스트로 확인한다.
 */
fun parseReply(status: Int, text: String): JsonElement {
    val obj = runCatching { json.parseToJsonElement(text) as JsonObject }.getOrNull()
    val ok = obj?.get("ok")?.jsonPrimitive?.booleanOrNull
    if (status !in 200..299 || obj == null || ok == null) throw ApiError(if (status == 429) "too_many_requests" else "server_error")
    if (!ok) {
        val err = obj["error"]?.jsonPrimitive?.contentOrNull ?: "server_error"
        throw ApiError(err.substringBefore(':'), err.substringAfter(':', ""))
    }
    return obj["data"] ?: JsonNull
}

/** 서버에 한 번 다녀온다(1~3초): POST {fn, p, token} → {ok, data | error}. 웹과 같은 입구를 쓴다. */
object Api {
    private val client = OkHttpClient.Builder()
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
        .writeTimeout(60, TimeUnit.SECONDS)
        .followRedirects(true) // Apps Script 는 답을 다른 주소로 넘겨서 준다(POST → GET)
        .build()
    private val TEXT_PLAIN = "text/plain;charset=utf-8".toMediaType()

    suspend fun call(fn: String, p: JsonObject = JsonObject(emptyMap()), token: String? = null): JsonElement =
        withContext(Dispatchers.IO) {
            val body = buildJsonObject {
                put("fn", fn)
                put("p", p)
                if (token != null) put("token", token)
            }.toString()
            val req = Request.Builder().url(BuildConfig.API_URL).post(body.toRequestBody(TEXT_PLAIN)).build()
            val (status, text) = try {
                client.newCall(req).execute().use { it.code to (it.body?.string() ?: "") }
            } catch (e: IOException) {
                throw ApiError("network")
            }
            parseReply(status, text)
        }
}
