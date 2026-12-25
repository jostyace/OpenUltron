package com.ultron.phone

import android.app.Activity
import android.app.SearchManager
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.media.AudioManager
import android.net.Uri
import android.os.BatteryManager
import android.os.Handler
import android.os.Looper
import android.provider.AlarmClock
import android.provider.MediaStore
import android.provider.Settings
import android.view.KeyEvent
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.Calendar
import java.util.Locale
import java.util.concurrent.Executors
import kotlin.math.roundToInt

@InvokeArg
class CommandArgs {
    var action: String = ""
    var text: String = ""
    var number: Int = -1
    var hour: Int = -1
    var minute: Int = -1
    var lang: String = ""
}

@InvokeArg
class LookupArgs {
    var kind: String = ""
    var query: String = ""
}

/**
 * The instant commands (frontend/src/lib/commands.ts), with what every app may do: no permission is
 * asked for. Media keys and volume are adapted from Vikas Kashyap's Ultron phone app (Player.kt).
 * Replies follow the language the frontend chose (Spanish for es-ES / es-MX).
 */
@TauriPlugin
class CommandPlugin(private val activity: Activity) : Plugin(activity) {
    private val work = Executors.newSingleThreadExecutor()
    private val audio get() = activity.getSystemService(Context.AUDIO_SERVICE) as AudioManager

    @Command
    fun run(invoke: Invoke) {
        val a = invoke.parseArgs(CommandArgs::class.java)
        val es = a.lang.startsWith("es")
        val said = try { act(a, es) } catch (_: ActivityNotFoundException) {
            if (a.action in CLOCK) (if (es) "Tu app de reloj no me deja poner eso. Por favor, ponlo tú." else "Your clock app doesn't let me set that. Please set it there yourself.") else null
        } catch (_: SecurityException) { if (es) "Tu teléfono no permitió eso." else "Your phone didn't allow that." }
        val answer = { text: String? -> invoke.resolve(JSObject().apply { if (text != null) put("said", text) }) }
        val sound = when (a.action) { "play", "next", "previous" -> true; "pause" -> false; else -> null }
        if (said == null || sound == null || said == silent(es)) return answer(said)
        // A music app may ignore the key, or none may be open: say what really happened.
        Handler(Looper.getMainLooper()).postDelayed({
            answer(
                if (audio.isMusicActive == sound) said
                else if (sound) (if (es) "No empezó a sonar nada. Abre primero tu app de música." else "Nothing started playing. Open your music app first.")
                else (if (es) "Sigue sonando. Pónlo en pausa en su app." else "It's still playing. Please pause it in its app.")
            )
        }, 1500)
    }

    /** A search page or news feed for frontend/src/lib/skills.ts. Only these two addresses, and no redirects: a web page can't send Ultron anywhere. */
    @Command
    fun lookup(invoke: Invoke) {
        val a = invoke.parseArgs(LookupArgs::class.java)
        val base = LOOKUPS[a.kind] ?: return invoke.reject("Unknown lookup")
        val india = Locale.getDefault().country == "IN"
        val where = if (a.kind == "news") (if (india) "&hl=en-IN&gl=IN&ceid=IN:en" else "&hl=en-US&gl=US&ceid=US:en") else ""
        val url = if (a.kind == "news" && a.query.isBlank()) "https://news.google.com/rss?${where.drop(1)}" else base + Uri.encode(a.query.take(200)) + where
        work.execute {
            var c: HttpURLConnection? = null
            try {
                c = URL(url).openConnection() as HttpURLConnection
                c.instanceFollowRedirects = false
                c.connectTimeout = 6_000
                c.readTimeout = 8_000
                c.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36")
                if (c.responseCode != 200) throw IOException("HTTP ${c.responseCode}")
                val page = c.inputStream.reader().use { r ->
                    val out = StringBuilder()
                    val part = CharArray(8192)
                    while (out.length < 400_000) { val n = r.read(part); if (n < 0) break; out.append(part, 0, n) }
                    out.toString()
                }
                invoke.resolve(JSObject().apply { put("page", page) })
            } catch (e: Exception) {
                invoke.reject("lookup failed: ${e.message}")
            } finally {
                c?.disconnect()
            }
        }
    }

    /** What Ultron says, or null when this phone can't: the sentence then goes to the AI. */
    private fun act(a: CommandArgs, es: Boolean): String? = when (a.action) {
        "open" -> open(a.text, es)
        "settings" -> PAGES[a.text]?.let { go(Intent(it)); if (es) "Abriendo ajustes." else "Opening settings." }
        "alarm" -> if (a.hour !in 0..23 || a.minute !in 0..59) null else {
            go(Intent(AlarmClock.ACTION_SET_ALARM).putExtra(AlarmClock.EXTRA_HOUR, a.hour).putExtra(AlarmClock.EXTRA_MINUTES, a.minute)
                .putExtra(AlarmClock.EXTRA_MESSAGE, a.text.take(60)).putExtra(AlarmClock.EXTRA_SKIP_UI, true))
            if (es) "Alarma puesta para las ${clock(a.hour, a.minute, true)}." else "Alarm set for ${clock(a.hour, a.minute)}."
        }
        "timer" -> if (a.number !in 1..86400) null else {
            countdown(a.number, "", es)?.let {
                if (es) "Tu app de reloj no acepta temporizadores de mi parte, así que puse una alarma para las $it." else "Your clock app doesn't take timers from me, so I set an alarm for $it instead."
            } ?: (if (es) "Temporizador iniciado: ${span(a.number, true)}." else "Timer started: ${span(a.number)}.")
        }
        "remindat" -> if (a.hour !in 0..23 || a.minute !in 0..59 || a.text.isBlank()) null else {
            go(Intent(AlarmClock.ACTION_SET_ALARM).putExtra(AlarmClock.EXTRA_HOUR, a.hour).putExtra(AlarmClock.EXTRA_MINUTES, a.minute)
                .putExtra(AlarmClock.EXTRA_MESSAGE, a.text.take(100)).putExtra(AlarmClock.EXTRA_SKIP_UI, true))
            if (es) "Te recordaré a las ${clock(a.hour, a.minute, true)}: ${a.text}. Está en tu app de reloj."
            else "I'll remind you at ${clock(a.hour, a.minute)}: ${a.text}. It's in your clock app."
        }
        "remindin" -> if (a.number !in 1..86400 || a.text.isBlank()) null else {
            val at = countdown(a.number, a.text.take(100), es)
            if (es) "Te recordaré ${if (at == null) "en ${span(a.number, true)}" else "a las $at"}: ${a.text}. Está en tu app de reloj."
            else "I'll remind you ${if (at == null) "in ${span(a.number)}" else "at $at"}: ${a.text}. It's in your clock app."
        }
        "pause" -> if (!audio.isMusicActive) silent(es) else { key(KeyEvent.KEYCODE_MEDIA_PAUSE); if (es) "Pausado." else "Paused." }
        "play" -> { key(KeyEvent.KEYCODE_MEDIA_PLAY); if (es) "Reproduciendo." else "Playing." }
        "next" -> { key(KeyEvent.KEYCODE_MEDIA_NEXT); if (es) "Siguiente." else "Next one." }
        "previous" -> { key(KeyEvent.KEYCODE_MEDIA_PREVIOUS); if (es) "La anterior." else "The one before." }
        "louder" -> { audio.adjustStreamVolume(AudioManager.STREAM_MUSIC, AudioManager.ADJUST_RAISE, AudioManager.FLAG_SHOW_UI); if (es) "Más volumen." else "Louder." }
        "quieter" -> { audio.adjustStreamVolume(AudioManager.STREAM_MUSIC, AudioManager.ADJUST_LOWER, AudioManager.FLAG_SHOW_UI); if (es) "Menos volumen." else "Quieter." }
        "volume" -> if (a.number !in 0..100) null else volume(a.number, es)
        "torch" -> torch(a.number == 1, es)
        "battery" -> battery(es)
        // The dialer opens with the number: you press call.
        "call" -> if (!Regex("""\+?\d{3,15}""").matches(a.text)) null else {
            go(Intent(Intent.ACTION_DIAL, Uri.fromParts("tel", a.text, null)))
            if (es) "Pulsa llamar cuando quieras." else "Press call when you're ready."
        }
        "playthis" -> play(a.text.take(100), es)
        else -> null
    }

    /** Starts a timer. Samsung's clock takes none from other apps: then it sets an alarm, and gives its time. */
    private fun countdown(seconds: Int, label: String, es: Boolean = false): String? {
        try {
            go(Intent(AlarmClock.ACTION_SET_TIMER).putExtra(AlarmClock.EXTRA_LENGTH, seconds).putExtra(AlarmClock.EXTRA_MESSAGE, label.ifEmpty { null }).putExtra(AlarmClock.EXTRA_SKIP_UI, true))
            return null
        } catch (e: ActivityNotFoundException) {
            val (hour, minute) = alarmFor(Calendar.getInstance(), seconds) ?: throw e
            go(Intent(AlarmClock.ACTION_SET_ALARM).putExtra(AlarmClock.EXTRA_HOUR, hour).putExtra(AlarmClock.EXTRA_MINUTES, minute)
                .putExtra(AlarmClock.EXTRA_MESSAGE, label.ifEmpty { null }).putExtra(AlarmClock.EXTRA_SKIP_UI, true))
            return clock(hour, minute, es)
        }
    }

    private fun go(intent: Intent) = activity.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))

    /** Only an app whose name is that, or starts with it: "open the door" is not for us. */
    private fun open(name: String, es: Boolean): String? {
        val pm = activity.packageManager
        val want = name.trim().lowercase()
        if (want.length < 2) return null
        val apps = pm.queryIntentActivities(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0)
            .map { it.loadLabel(pm).toString() to it.activityInfo.packageName }
        // Names people use in Spanish on a phone whose app labels are still in English.
        val names = ALIASES[want] ?: listOf(want)
        val (label, id) = apps.firstOrNull { it.first.lowercase() in names }
            ?: apps.filter { a -> names.any { a.first.lowercase().startsWith("$it ") } }.minByOrNull { it.first.length }
            ?: return null
        go(pm.getLaunchIntentForPackage(id) ?: return null)
        return if (es) "Abriendo $label." else "Opening $label."
    }

    private fun key(code: Int) {
        audio.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, code))
        audio.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_UP, code))
    }

    private fun volume(percent: Int, es: Boolean): String {
        val most = audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
        audio.setStreamVolume(AudioManager.STREAM_MUSIC, (percent * most / 100.0).roundToInt().coerceAtLeast(if (percent > 0) 1 else 0), AudioManager.FLAG_SHOW_UI)
        return if (es) {
            if (percent == 0) "Silenciado." else "Volumen $percent por ciento."
        } else {
            if (percent == 0) "Muted." else "Volume $percent percent."
        }
    }

    private fun torch(on: Boolean, es: Boolean): String {
        val cameras = activity.getSystemService(Context.CAMERA_SERVICE) as CameraManager
        val none = if (es) "Este teléfono no tiene linterna." else "This phone has no flashlight."
        return try {
            val id = cameras.cameraIdList.firstOrNull { cameras.getCameraCharacteristics(it).get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true } ?: return none
            cameras.setTorchMode(id, on)
            if (es) (if (on) "Linterna encendida." else "Linterna apagada.") else (if (on) "Flashlight on." else "Flashlight off.")
        } catch (_: Exception) {
            if (es) "La cámara está ocupada, así que no puedo cambiar la linterna." else "The camera is busy, so I can't switch the flashlight."
        }
    }

    private fun battery(es: Boolean): String {
        val b = activity.getSystemService(Context.BATTERY_SERVICE) as BatteryManager
        val level = b.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)
        return if (es) "Tu batería está al $level por ciento${if (b.isCharging) ", y cargando" else ""}."
        else "Your battery is at $level percent${if (b.isCharging) ", and charging" else ""}."
    }

    /** Your music app plays it; without one that takes a search, YouTube shows it. */
    private fun play(what: String, es: Boolean): String? {
        if (what.isBlank()) return null
        val ask = Intent(MediaStore.INTENT_ACTION_MEDIA_PLAY_FROM_SEARCH).putExtra(SearchManager.QUERY, what).putExtra(MediaStore.EXTRA_MEDIA_FOCUS, "vnd.android.cursor.item/*")
        return try {
            // With several music apps and no favourite, Android asks which one.
            val asks = activity.packageManager.resolveActivity(ask, PackageManager.MATCH_DEFAULT_ONLY)?.activityInfo?.packageName == "android"
            go(ask)
            if (es) (if (asks) "Elige la app que debe reproducir $what." else "Reproduciendo $what.")
            else (if (asks) "Pick the app that should play $what." else "Playing $what.")
        } catch (_: ActivityNotFoundException) {
            go(Intent(Intent.ACTION_VIEW, Uri.parse("https://www.youtube.com/results?search_query=${Uri.encode(what)}")))
            if (es) "Aquí tienes $what en YouTube." else "Here is $what on YouTube."
        }
    }

    companion object {
        private val LOOKUPS = mapOf("web" to "https://html.duckduckgo.com/html/?q=", "news" to "https://news.google.com/rss/search?q=")
        private val ALIASES = mapOf(
            "camara" to listOf("camara", "cámara", "camera"),
            "reloj" to listOf("reloj", "relojes", "clock"),
            "telefono" to listOf("telefono", "teléfono", "phone"),
            "calculadora" to listOf("calculadora", "calculator"),
            "ajustes" to listOf("ajustes", "configuración", "configuracion", "settings"),
            "configuracion" to listOf("ajustes", "configuración", "configuracion", "settings"),
            "galeria" to listOf("galeria", "galería", "gallery", "photos", "fotos"),
            "mensajes" to listOf("mensajes", "messages"),
            "contactos" to listOf("contactos", "contacts"),
            "musica" to listOf("musica", "música", "music", "youtube music", "spotify"),
            "ajustes rapidos" to listOf("ajustes", "settings"),
        )
        private val PAGES = mapOf(
            "main" to Settings.ACTION_SETTINGS, "wifi" to Settings.ACTION_WIFI_SETTINGS, "bluetooth" to Settings.ACTION_BLUETOOTH_SETTINGS,
            "display" to Settings.ACTION_DISPLAY_SETTINGS, "sound" to Settings.ACTION_SOUND_SETTINGS, "battery" to Intent.ACTION_POWER_USAGE_SUMMARY,
            "storage" to Settings.ACTION_INTERNAL_STORAGE_SETTINGS, "apps" to Settings.ACTION_APPLICATION_SETTINGS,
            "location" to Settings.ACTION_LOCATION_SOURCE_SETTINGS, "notifications" to "android.settings.ALL_APPS_NOTIFICATION_SETTINGS",
        )

        fun silent(es: Boolean = false): String = if (es) "No se está reproduciendo nada." else "Nothing is playing."

        fun clock(h: Int, m: Int, es: Boolean = false): String =
            if (es) "${"%02d".format(h)}:${"%02d".format(m)}"
            else "${if (h % 12 == 0) 12 else h % 12}:${"%02d".format(m)} ${if (h < 12) "AM" else "PM"}"

        fun span(s: Int, es: Boolean = false): String = if (es) {
            listOf(s / 3600 to "hora", s / 60 % 60 to "minuto", s % 60 to "segundo")
                .filter { it.first > 0 }.joinToString(" ") { "${it.first} ${it.second}${if (it.first == 1) "" else "s"}" }
        } else {
            listOf(s / 3600 to "hour", s / 60 % 60 to "minute", s % 60 to "second")
                .filter { it.first > 0 }.joinToString(" ") { "${it.first} ${it.second}${if (it.first == 1) "" else "s"}" }
        }
    }
}

private val CLOCK = setOf("alarm", "timer", "remindat", "remindin")

/** The alarm that stands in for a timer: whole minutes, never early. Null when an alarm can't: under a minute, or a day away. */
internal fun alarmFor(now: Calendar, seconds: Int): Pair<Int, Int>? {
    if (seconds !in 60..86_000) return null
    val at = (now.clone() as Calendar).apply { add(Calendar.SECOND, seconds + 59) }
    return at.get(Calendar.HOUR_OF_DAY) to at.get(Calendar.MINUTE)
}
