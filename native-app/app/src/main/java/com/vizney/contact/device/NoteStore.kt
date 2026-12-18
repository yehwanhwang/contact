package com.vizney.contact.device

import android.content.Context
import com.vizney.contact.data.NoteBook
import com.vizney.contact.data.decodeBook
import com.vizney.contact.data.encodeBook
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.io.File

/**
 * 만남 기록장(NoteBook)을 폰 안 파일 하나(files/notes.json)에 둔다.
 *  - 서버로 보내지 않는다. 안드로이드 자동 백업에는 이 파일만 들어간다(res/xml/backup_rules.xml).
 *  - 화면과 새 연락처 알아채기(ContactsJob)가 함께 쓰므로 고칠 때는 늘 update 로, 한 번에 하나씩.
 *  - 쓸 때는 옆 파일에 다 쓴 뒤 바꿔 끼워, 쓰다가 꺼져도 앞의 기록이 남는다.
 */
object NoteStore {
    private const val NAME = "notes.json"
    private lateinit var file: File
    private val lock = Mutex()
    private val _book = MutableStateFlow(NoteBook())
    val book: StateFlow<NoteBook> = _book
    @Volatile private var loaded = false

    fun init(context: Context) {
        if (::file.isInitialized) return
        file = File(context.applicationContext.filesDir, NAME)
    }

    private fun load() {
        if (loaded) return
        if (file.exists()) {
            // 읽을 수 없는 파일은 옆에 남겨 두고 빈 기록장으로 시작한다(덮어써서 잃지 않게)
            decodeBook(file.readText())?.let { _book.value = it } ?: file.copyTo(File(file.parentFile, "$NAME.broken"), overwrite = true)
        }
        loaded = true
    }

    /** 처음 한 번 파일을 읽는다. 화면이 열릴 때 부른다 */
    suspend fun ready(): NoteBook = withContext(Dispatchers.IO) { lock.withLock { load(); _book.value } }

    /** 기록장을 고치고 바뀌었으면 파일에 쓴다. 고친 기록장을 돌려준다 */
    suspend fun update(change: (NoteBook) -> NoteBook): NoteBook = withContext(Dispatchers.IO) {
        lock.withLock {
            load()
            val old = _book.value
            val new = change(old)
            if (new != old) {
                val tmp = File(file.parentFile, "$NAME.tmp")
                tmp.writeText(encodeBook(new))
                if (!tmp.renameTo(file)) { file.delete(); tmp.renameTo(file) }
                _book.value = new
            }
            new
        }
    }
}
