package com.vizney.sos.ui

import android.content.Context
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.requiredSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Snackbar
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.activity.compose.BackHandler
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.kakao.sdk.auth.model.OAuthToken
import com.kakao.sdk.common.model.ClientError
import com.kakao.sdk.common.model.ClientErrorCause
import com.kakao.sdk.user.UserApiClient
import com.vizney.sos.BuildConfig
import com.vizney.sos.R
import com.vizney.sos.data.ApiError
import com.vizney.sos.data.Auth
import com.vizney.sos.data.AuthState
import com.vizney.sos.data.errorText
import com.vizney.sos.ui.theme.LocalPalette
import com.vizney.sos.ui.theme.T
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

/** 앱의 맨 바깥: 로그인 여부에 따라 화면을 고른다. 화면 하나하나는 작업 6 '화면 옮기기'에서 채운다. */
@Composable
fun AppRoot() {
    val p = LocalPalette.current
    val auth by Auth.state.collectAsState()
    val snack = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()
    val say: (String) -> Unit = { msg -> scope.launch { snack.showSnackbar(msg) } }
    Box(Modifier.fillMaxSize().background(p.bg)) {
        when (val a = auth) {
            AuthState.Loading -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(color = p.ink, strokeWidth = 2.dp)
            }
            AuthState.LoggedOut -> LoginScreen(say)
            is AuthState.LoggedIn -> HomePlaceholder(a.name)
        }
        // 알림은 아래에, 한 번에 하나 (웹과 같다)
        SnackbarHost(snack, Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(16.dp)) {
            ToastBox(it.visuals.message)
        }
    }
}

// ---- 로그인 ----

/** 카카오톡이 있으면 카카오톡으로, 없거나 안 되면 카카오계정으로 로그인해 액세스 토큰을 받는다 */
private suspend fun kakaoAccessToken(context: Context): String = suspendCancellableCoroutine { cont ->
    val client = UserApiClient.instance
    val done: (OAuthToken?, Throwable?) -> Unit = { token, error ->
        when {
            error != null -> cont.resumeWithException(error)
            token != null -> cont.resume(token.accessToken)
            else -> cont.resumeWithException(ApiError("login_failed"))
        }
    }
    if (client.isKakaoTalkLoginAvailable(context)) {
        client.loginWithKakaoTalk(context) { token, error ->
            if (error != null && !(error is ClientError && error.reason == ClientErrorCause.Cancelled)) {
                // 카카오톡에 로그인돼 있지 않은 경우 등: 카카오계정으로 다시
                client.loginWithKakaoAccount(context, callback = done)
            } else done(token, error)
        }
    } else client.loginWithKakaoAccount(context, callback = done)
}

@Composable
private fun LoginScreen(say: (String) -> Unit) {
    val p = LocalPalette.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    Column(
        Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().verticalScroll(rememberScrollState()).padding(28.dp),
    ) {
        Spacer(Modifier.height(96.dp))
        // 앱 아이콘 그대로(먹색 바탕 + 흰 카드 + 사람). 108dp 두 겹 중 가운데 72dp 가 보이게 64 → 96 으로 그린다
        Box(Modifier.size(64.dp).clip(RoundedCornerShape(16.dp)), contentAlignment = Alignment.Center) {
            Image(painterResource(R.mipmap.ic_launcher_background), contentDescription = null, modifier = Modifier.requiredSize(96.dp))
            Image(painterResource(R.mipmap.ic_launcher_foreground), contentDescription = null, modifier = Modifier.requiredSize(96.dp))
        }
        Spacer(Modifier.height(20.dp))
        Text("비상연락망", style = T.title, modifier = Modifier.semantics { heading() })
        Spacer(Modifier.height(10.dp))
        Text("연락이 안 될 때 전화해 볼 사람을 적어 두고, 연결된 사람끼리 봐요.", style = T.body, color = p.muted)
        Spacer(Modifier.height(64.dp))
        KakaoButton(if (busy) "들어가는 중…" else "카카오로 시작하기", modifier = Modifier.fillMaxWidth(), enabled = !busy) {
            if (BuildConfig.KAKAO_NATIVE_APP_KEY.isEmpty()) {
                say(errorText("kakao_not_ready"))
                return@KakaoButton
            }
            busy = true
            scope.launch {
                try {
                    Auth.loginWithKakaoToken(kakaoAccessToken(context))
                } catch (e: ClientError) {
                    if (e.reason != ClientErrorCause.Cancelled) say(errorText("login_failed"))
                } catch (e: ApiError) {
                    say(e.message ?: errorText("server_error"))
                } catch (e: CancellationException) {
                    throw e // 로그인이 끝나 화면이 바뀐 것: 오류가 아니다
                } catch (e: Exception) {
                    say(errorText("login_failed"))
                } finally {
                    busy = false
                }
            }
        }
        Spacer(Modifier.height(12.dp))
        Text("카카오에서는 닉네임만 받아요.", style = T.small, color = p.muted, modifier = Modifier.align(Alignment.CenterHorizontally))
    }
}

// ---- 로그인한 뒤 (자리만) ----

@Composable
private fun HomePlaceholder(name: String?) {
    val p = LocalPalette.current
    val scope = rememberCoroutineScope()
    // 디자인 보기: 화면을 옮기기 전(작업 6)까지 미리 보기 앱에서 부품을 폰으로 확인하는 자리
    var gallery by remember { mutableStateOf(false) }
    var pickTrial by remember { mutableStateOf(false) }
    if (pickTrial) {
        BackHandler { pickTrial = false }
        Box(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding()) { PickTrial(onBack = { pickTrial = false }) }
        return
    }
    if (gallery) {
        BackHandler { gallery = false }
        Box(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding()) { DesignGallery(onBack = { gallery = false }) }
        return
    }
    Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding()) {
        TopBar(onBack = null, title = "비상연락망")
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 24.dp)) {
            Spacer(Modifier.height(24.dp))
            Text(if (name != null) "${name}님, 들어왔어요." else "들어왔어요.", style = T.bodyBold)
            Spacer(Modifier.height(8.dp))
            Text("화면은 지금 만들고 있어요. 지금은 웹 비상연락망을 써 주세요.", style = T.body, color = p.muted)
        }
        BigButton("디자인 보기", Modifier.fillMaxWidth().padding(horizontal = 24.dp), kind = ButtonKind.Secondary) { gallery = true }
        Spacer(Modifier.height(12.dp))
        BigButton("연락처 고르기 시험", Modifier.fillMaxWidth().padding(horizontal = 24.dp), kind = ButtonKind.Secondary) { pickTrial = true }
        Spacer(Modifier.height(12.dp))
        Pill("나가기", modifier = Modifier.align(Alignment.CenterHorizontally).padding(bottom = 24.dp)) {
            scope.launch { Auth.signOut() }
        }
    }
}
