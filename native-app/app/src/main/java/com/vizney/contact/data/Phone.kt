package com.vizney.contact.data

// 전화번호 정리. 웹 web/js/phone.js 를 그대로 옮겼다(서버가 같은 저장 형식을 받아야 한다).
// 저장은 숫자만(국내 번호는 0으로 시작, 해외 번호는 +로 시작), 표시는 하이픈을 넣는다.

private val KR_WITHOUT_PLUS = Regex("^82(10|11|16|17|18|19|2|3\\d|4\\d|5\\d|6\\d|70)\\d{6,8}$")
private val DOMESTIC = listOf(
    Regex("^01[016789]\\d{7,8}$"), // 휴대전화
    Regex("^02\\d{7,8}$"), // 서울
    Regex("^0[3-6]\\d\\d{7,8}$"), // 지역번호
    Regex("^0(70|50\\d|80)\\d{7,8}$"), // 인터넷전화·안심번호
    Regex("^1[5-9]\\d{6}$"), // 대표번호 15XX-XXXX
)

/** 입력을 저장 형식으로. 전화번호로 볼 수 없으면 "". */
fun normalizePhone(input: String?): String {
    val s = input?.trim().orEmpty()
    if (s.isEmpty()) return ""
    val plus = s.startsWith("+") || s.startsWith("00")
    var d = s.filter { it in '0'..'9' }
    if (s.startsWith("00")) d = d.drop(2)
    if (plus) {
        if (d.startsWith("82")) {
            d = "0" + d.drop(2).removePrefix("0")
        } else {
            return if (d.length in 8..15) "+$d" else ""
        }
    } else if (KR_WITHOUT_PLUS.matches(d)) {
        d = "0" + d.drop(2) // "82 10 1234 5678" 처럼 + 없이 적은 국가번호
    }
    return if (DOMESTIC.any { it.matches(d) }) d else ""
}

/** 저장 형식 → 보기 좋은 표기 */
fun formatPhone(p: String?): String {
    if (p.isNullOrEmpty()) return ""
    if (p.startsWith("+")) return p
    val three = listOf(
        Regex("^(01\\d)(\\d{3,4})(\\d{4})$"),
        Regex("^(02)(\\d{3,4})(\\d{4})$"),
        Regex("^(050\\d)(\\d{3,4})(\\d{4})$"),
        Regex("^(0\\d\\d)(\\d{3,4})(\\d{4})$"),
    )
    for (r in three) r.matchEntire(p)?.let { m -> return m.groupValues.drop(1).joinToString("-") }
    Regex("^(1\\d{3})(\\d{4})$").matchEntire(p)?.let { m -> return m.groupValues.drop(1).joinToString("-") }
    return p
}

/**
 * 적는 동안의 표기: 숫자만 눌러도 하이픈이 따라 들어간다. "0101234" → "010-1234", "01012345678" → "010-1234-5678".
 * 끝에 하이픈을 남기지 않아 지울 때 걸리지 않는다. 해외 번호(+)와 숫자가 아닌 글이 섞인 것은 손대지 않는다.
 */
fun formatTyping(value: String?): String {
    val raw = value.orEmpty()
    if (raw.any { !(it in '0'..'9' || it.isWhitespace() || it == '(' || it == ')' || it == '-') }) return raw
    val d = raw.filter { it in '0'..'9' }
    val head = when {
        d.startsWith("02") -> 2
        Regex("^050\\d").containsMatchIn(d) -> 4
        d.startsWith("0") -> 3
        Regex("^1[5-9]").containsMatchIn(d) -> 4
        else -> 0
    }
    if (head == 0 || d.length <= head) return d
    val rest = d.substring(head)
    if (!d.startsWith("0")) return "${d.take(head)}-$rest" // 대표번호 15XX-XXXX
    // 가운데 자리: 010은 늘 네 자리다. 그 밖(02, 031, 011 등)은 일곱 자리까지 세 자리, 여덟 자리면 네 자리.
    val mid = if (d.startsWith("010") || rest.length >= 8) 4 else 3
    if (rest.length <= mid) return "${d.take(head)}-$rest"
    return "${d.take(head)}-${rest.take(mid)}-${rest.substring(mid)}"
}

private val LABELS = Regex("(휴대전화|휴대폰|핸드폰|전화번호|연락처|전화|모바일|mobile|phone|tel|cell|이름|성명|name)\\s*[:：]?", RegexOption.IGNORE_CASE)
private val NUMBER_IN_TEXT = Regex("(\\+?\\d[\\d\\s().-]{6,18}\\d)")

data class NameAndPhone(val name: String, val phone: String)

/**
 * 붙여넣은 글에서 이름과 번호를 찾는다.
 *  "홍길동 010-1234-5678", "010 1234 5678 홍길동", "홍길동\n휴대전화 010-1234-5678" 등
 */
fun extractContact(text: String?): NameAndPhone {
    val raw = text.orEmpty()
    val m = NUMBER_IN_TEXT.find(raw) ?: return NameAndPhone(raw.trim().take(30), "")
    val phone = normalizePhone(m.value)
    if (phone.isEmpty()) return NameAndPhone(raw.trim().take(30), "")
    val name = (raw.substring(0, m.range.first) + " " + raw.substring(m.range.last + 1))
        .replace(LABELS, " ")
        .replace(Regex("[\\r\\n\\t,;|/]+"), " ")
        .replace(Regex("\\s+"), " ")
        .trim()
        .take(30)
    return NameAndPhone(name, phone)
}
