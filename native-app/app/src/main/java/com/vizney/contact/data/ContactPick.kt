package com.vizney.contact.data

// 폰 연락처에서 한 분을 골랐을 때 무엇을 할지 정한다. 안드로이드에 기대지 않아 단위 테스트로 확인한다.
// 고르는 화면 자체는 device/PhoneContacts.kt (권한 없이 폰의 연락처 앱을 띄운다).

/** 비상연락처 한도(서버 too_many_contacts 와 같다) */
const val CONTACT_LIMIT = 20

/** 폰의 연락처 앱에서 돌아온 것 */
sealed interface PhonePick {
    /** 한 분의 이름과, 그분의 번호 중 고른 하나 (번호는 폰에 적힌 그대로) */
    data class Picked(val name: String?, val number: String?) : PhonePick
    /** 고르지 않고 뒤로 나왔다 */
    data object Cancelled : PhonePick
    /** 연락처 화면을 여는 앱이 없다 */
    data object NoApp : PhonePick
    /** 골랐는데 읽지 못했다 */
    data object Unreadable : PhonePick
}

/** 고른 뒤 할 일 */
sealed interface PickOutcome {
    /** 바로 넣는다 (한 번 더 묻지 않는다) */
    data class Add(val name: String, val phone: String) : PickOutcome
    /** 말없이 끝낸다 (스스로 뒤로 나왔다) */
    data object Quiet : PickOutcome
    /** 넣지 않고 알린다. 아래의 직접 적는 칸을 함께 펼친다 */
    data class Tell(val text: String, val openManual: Boolean = false) : PickOutcome
}

/**
 * @param existing 이미 넣은 번호(저장 형식)
 * @param count 지금 넣은 수
 */
fun decidePick(pick: PhonePick, existing: Collection<String>, count: Int, limit: Int = CONTACT_LIMIT): PickOutcome = when (pick) {
    PhonePick.Cancelled -> PickOutcome.Quiet
    PhonePick.NoApp -> PickOutcome.Tell("이 폰에서는 연락처 화면을 열지 못했어요. 아래 칸에 적어 주세요.", openManual = true)
    PhonePick.Unreadable -> PickOutcome.Tell("고른 분을 읽지 못했어요. 한 번 더 골라 주세요.")
    is PhonePick.Picked -> {
        val phone = normalizePhone(pick.number)
        val name = pick.name.orEmpty().trim().replace(Regex("\\s+"), " ").take(30).ifEmpty { formatPhone(phone) }
        when {
            count >= limit -> PickOutcome.Tell("${limit}명이 다 찼어요. 새로 넣으려면 목록에서 먼저 한 분을 빼 주세요.")
            phone.isEmpty() -> PickOutcome.Tell(
                if (pick.number.isNullOrBlank()) "고른 분에게 저장된 전화번호가 없어요. 번호가 있는 분을 골라 주세요."
                else "${pick.number?.trim()}은 전화를 걸 수 있는 번호로 보이지 않아요. 다른 번호를 골라 주세요.",
            )
            phone in existing -> PickOutcome.Tell("${name}님은 이미 넣은 번호예요.")
            else -> PickOutcome.Add(name, phone)
        }
    }
}

/** 넣은 뒤 알림 */
fun addedText(name: String) = "${name}님을 넣었어요."
