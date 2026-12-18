package com.vizney.contact.ui

// 화면에 보이는 글을 다듬는 함수들. 웹(web/js/ui.js)과 같은 규칙이다. 전화번호 표기는 data/Phone.kt 의 formatPhone.

/**
 * 이름 칸에 넣을 글자. 가족은 성이 같으므로 성이 아니라 이름을 쓴다: '황예환' → '예환'.
 * 한글 두 글자 이름('이솔')은 그대로, 한글이 아니면 앞의 두 글자('Mom' → 'Mo').
 */
fun initials(name: String?): String {
    val word = (name ?: "").trim().split(Regex("\\s+")).firstOrNull().orEmpty()
    val chars = word.codePoints().toArray().map { String(Character.toChars(it)) }
    if (chars.isEmpty()) return "?"
    val hangul = chars.all { it.length == 1 && it[0] in '가'..'힣' }
    return (if (hangul && chars.size > 2) chars.takeLast(2) else chars.take(2)).joinToString("")
}

/** 받침에 맞는 조사. josa("영숙", "과/와") → "영숙과", josa("할머니", "을/를") → "할머니를" */
fun josa(word: String, pair: String): String {
    val (withFinal, without) = pair.split("/")
    val text = word.trim()
    val code = text.lastOrNull()?.code ?: 0
    val jong = if (code in 0xAC00..0xD7A3) (code - 0xAC00) % 28 else 0
    val plain = jong == 0 || (withFinal == "으로" && jong == 8) // '로'는 ㄹ 받침 뒤에도 쓴다
    return text + if (plain) without else withFinal
}

