package com.vizney.sos.data

import android.content.Context
import android.content.SharedPreferences
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put

sealed interface AuthState {
    data object Loading : AuthState
    data object LoggedOut : AuthState
    /** 로그인됨. name 은 서버에 들어온 사람이면 그 이름, 아직이면 null */
    data class LoggedIn(val name: String?) : AuthState
}

/**
 * 로그인 토큰을 기기에 두고, 서버와 이야기할 때 붙인다.
 * 서버의 로그인 토큰은 1년짜리이고 시트에는 해시만 있다(웹과 같다). 카카오 토큰은 서버에 넘기고 버린다.
 */
object Auth {
    private lateinit var prefs: SharedPreferences
    val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    private val _state = MutableStateFlow<AuthState>(AuthState.Loading)
    val state: StateFlow<AuthState> = _state

    private var token: String? = null

    fun init(context: Context) {
        prefs = context.getSharedPreferences("sos", Context.MODE_PRIVATE)
        token = prefs.getString("token", null)
        val name = prefs.getString("name", null)
        // 서버(1~3초)를 기다리지 않고 마지막 상태로 바로 연다
        _state.value = if (token == null) AuthState.LoggedOut else AuthState.LoggedIn(name)
        if (token != null) scope.launch { try { refresh() } catch (e: Exception) { } }
    }

    /**
     * 카카오 SDK 가 준 액세스 토큰을 서버가 카카오에 확인하고 로그인 토큰을 준다(서버 함수 loginKakaoToken).
     * 화면이 바뀌어도 끝까지 가도록 앱 범위에서 돈다.
     */
    suspend fun loginWithKakaoToken(accessToken: String) = scope.async {
        val d = try {
            Api.call("loginKakaoToken", buildJsonObject { put("accessToken", accessToken) }).jsonObject
        } catch (e: ApiError) {
            // 서버가 아직 이 함수를 모르면 bad_request 가 온다(작업 5 '서버 앱 입구' 전)
            throw if (e.code == "bad_request" || e.code == "login_failed") ApiError("app_login_server") else e
        }
        token = d["token"]!!.jsonPrimitive.content
        prefs.edit().putString("token", token).apply()
        _state.value = AuthState.LoggedIn(null)
        refresh()
    }.await()

    /** 서버의 home 으로 로그인이 살아 있는지, 들어온 사람인지 본다 */
    private suspend fun refresh() {
        val home = rpc("home").jsonObject
        val exists = home["exists"]?.jsonPrimitive?.booleanOrNull == true
        val name = if (exists) home["me"]?.jsonObject?.get("name")?.jsonPrimitive?.contentOrNull else null
        prefs.edit().putString("name", name).apply()
        _state.value = AuthState.LoggedIn(name)
    }

    suspend fun signOut() {
        val t = token
        drop()
        if (t != null) try { Api.call("logout", token = t) } catch (e: Exception) { }
    }

    private fun drop() {
        token = null
        prefs.edit().clear().apply()
        _state.value = AuthState.LoggedOut
    }

    /** 로그인이 필요한 서버 함수. 로그인이 풀렸으면 처음 화면으로 돌아간다 */
    suspend fun rpc(fn: String, p: JsonObject = JsonObject(emptyMap())) =
        try {
            Api.call(fn, p, token ?: throw ApiError("not_authenticated"))
        } catch (e: ApiError) {
            if (e.code == "not_authenticated") drop()
            throw e
        }
}
