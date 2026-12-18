package com.vizney.contact.data

/** 서버(Apps Script)가 돌려준 오류. message 는 사용자에게 보여 줄 한국어 문장. */
class ApiError(val code: String, val detail: String = "") : Exception(errorText(code))

/** 웹(web/js/ui.js 의 MESSAGES)과 같은 문구. 서버 오류 코드가 늘면 둘 다 더한다. */
private val MESSAGES = mapOf(
    "network" to "인터넷에 연결되지 않았어요. 연결을 확인하고 다시 해 주세요.",
    "not_authenticated" to "로그인이 풀렸어요. 카카오로 다시 들어와 주세요.",
    "login_failed" to "카카오로 들어오지 못했어요. 다시 해 주세요.",
    "login_cancelled" to "카카오 로그인을 마치지 않았어요. 들어오려면 다시 눌러 주세요.",
    "kakao_not_ready" to "카카오 로그인이 아직 준비되지 않았어요. 만든 사람에게 알려 주세요.",
    "app_login_server" to "서버가 아직 앱 로그인을 받지 못해요. 만든 사람에게 알려 주세요.",
    "not_configured" to "서버 설정이 아직 덜 됐어요. 만든 사람에게 알려 주세요.",
    "busy" to "지금 사람이 많아요. 잠시 뒤 다시 해 주세요.",
    "no_account" to "이름을 아직 정하지 않았어요. 처음 화면으로 돌아가 주세요.",
    "not_found" to "찾을 수 없어요. 연결이 끊겼거나 이미 지워졌을 수 있어요.",
    "name_required" to "이름을 넣어 주세요.",
    "name_too_long" to "이름이 너무 길어요. 조금 줄여 주세요.",
    "bad_phone" to "전화번호를 확인해 주세요.",
    "duplicate_phone" to "이미 넣은 번호예요.",
    "too_many_contacts" to "한 사람에 20명까지 넣을 수 있어요.",
    "too_many_people" to "연결할 수 있는 사람 수(50명)를 넘었어요.",
    "too_many_circles" to "한 사람이 들어갈 수 있는 연결(30개)을 넘었어요.",
    "too_many_links" to "열어 둔 링크가 너무 많아요. 설정에서 안 쓴 링크를 거둬 주세요.",
    "too_many_knocks" to "이 링크를 누르고 기다리는 사람이 너무 많아요. 보낸 분께 새 링크를 받아 주세요.",
    "circle_full" to "이 연결은 20명이 다 찼어요.",
    "not_owner" to "연결을 만든 사람만 할 수 있어요.",
    "use_leave" to "나는 '이 연결에서 나가기'로 나와 주세요.",
    "request_gone" to "이미 답했거나 7일이 지난 요청이에요.",
    "invite_gone" to "닫힌 링크예요. 보낸 분이 거뒀어요.",
    "invite_expired" to "7일이 지나 닫힌 링크예요. 보낸 분께 새 링크를 받아 주세요.",
    "own_invite" to "내가 보낸 링크예요. 가족에게 보내 주세요.",
    "server_error" to "서버에서 처리하지 못했어요. 잠시 뒤 다시 해 주세요.",
    "too_many_requests" to "요청이 너무 잦아요. 잠시 뒤 다시 해 주세요.",
    "bad_request" to "보낸 값이 올바르지 않아요.",
)

fun errorText(code: String): String = MESSAGES[code] ?: MESSAGES.getValue("server_error")
