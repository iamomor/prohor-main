package org.prohor.sync

import android.content.Context
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.time.TimeRangeFilter
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

object StepSync {
    const val backgroundRead = "android.permission.health.READ_HEALTH_DATA_IN_BACKGROUND"
    const val historyRead = "android.permission.health.READ_HEALTH_DATA_HISTORY"
    val dhaka: ZoneId = ZoneId.of("Asia/Dhaka")
    private val lock = Mutex()
    private data class Batch(
        val steps: List<JSONObject>, val metrics: List<JSONObject>, val observations: List<JSONObject> = emptyList(),
        val historySelection: String? = null, val nextThrough: LocalDate? = null,
    )

    private fun syntheticMeasurements(context: Context): Batch {
        val readAt = Instant.now()
        val day = readAt.atZone(dhaka).toLocalDate()
        val date = day.toString()
        val fixture = mapOf(
            Measurement.STEPS to 1400, Measurement.HEART to 72, Measurement.RESTING to 61,
            Measurement.SLEEP to 425, Measurement.OXYGEN to 98, Measurement.DISTANCE to 1100, Measurement.EXERCISE to 22,
        )
        val rows = Measurement.selected(context).mapNotNull { type ->
            val measured = day.atStartOfDay(dhaka).toInstant().takeIf { type == Measurement.RESTING || type == Measurement.OXYGEN }
            fixture[type]?.let { MeasurementValue(it, "test.prohor_sync", measured).row(type, date, readAt) }
        }
        val (steps, metrics) = rows.partition { it.has("steps") }
        return Batch(steps, metrics)
    }

    private suspend fun read(context: Context, background: Boolean, extended: Boolean, store: LinkStore): Batch {
        check(HealthConnectClient.getSdkStatus(context) == HealthConnectClient.SDK_AVAILABLE)
        val health = HealthConnectClient.getOrCreate(context)
        val granted = health.permissionController.getGrantedPermissions()
        val chosen = Measurement.selected(context).filter { it.permission in granted }
        if (chosen.isEmpty() || (background && backgroundRead !in granted) || (extended && historyRead !in granted)) throw SecurityException()
        val readAt = Instant.now()
        val today = readAt.atZone(dhaka).toLocalDate()
        val steps = mutableListOf<JSONObject>()
        val metrics = mutableListOf<JSONObject>()
        val observations = mutableListOf<JSONObject>()
        val history = if (Measurement.includeEarlierDays(context)) (if (background) 6L else 29L) else 0L
        val selection = chosen.joinToString("_") { it.key }.takeIf { extended }
        val through = selection?.let { store.historyThrough(it)?.let(LocalDate::parse) ?: today.minusDays(30) } ?: today
        val oldest = today.minusDays(365)
        if (through < oldest) return Batch(emptyList(), emptyList())
        val first = if (extended) maxOf(oldest, through.minusDays(6)) else today.minusDays(history)
        for (day in generateSequence(first) { it.plusDays(1) }.takeWhile { it <= through }) {
            val start = day.atStartOfDay(dhaka).toInstant()
            val end = minOf(day.plusDays(1).atStartOfDay(dhaka).toInstant(), readAt)
            if (!start.isBefore(end)) continue
            val time = TimeRangeFilter.between(start, end)
            for (type in chosen) {
                val measurement = try { health.measurement(type, time) }
                catch (_: UnsupportedOperationException) { null }
                val row = measurement?.row(type, day.toString(), readAt) ?: continue
                (if (type == Measurement.STEPS) steps else metrics).add(row)
            }
            observations += health.observations(chosen, day, start, end, store)
        }
        return Batch(steps, metrics, observations, selection, first.minusDays(1).takeIf { extended })
    }

    suspend fun sync(context: Context, background: Boolean = false, extended: Boolean = false): SyncResult = lock.withLock {
        if ((!BuildConfig.SYNTHETIC_PILOT && !BuildConfig.REAL_DATA_ENABLED) ||
            (BuildConfig.SYNTHETIC_PILOT && (background || extended)) || (background && extended)) return@withLock SyncResult.ERROR
        val store = LinkStore(context)
        val token = store.token() ?: return@withLock SyncResult.LINK
        if (BuildConfig.REAL_DATA_ENABLED && !store.hasHealthConsent()) return@withLock SyncResult.CONSENT
        if (BuildConfig.REAL_DATA_ENABLED && HealthConnectClient.getSdkStatus(context) != HealthConnectClient.SDK_AVAILABLE) {
            return@withLock SyncResult.HEALTH_CONNECT_UNAVAILABLE
        }
        if (BuildConfig.REAL_DATA_ENABLED) {
            val response = withContext(Dispatchers.IO) { PhoneApi.verifyLink(token) }
            if (store.token() != token) return@withLock SyncResult.LINK
            if (response != 200) {
                if (response == 401) store.clear()
                return@withLock failedUpload(response)
            }
        }
        val batch = if (BuildConfig.SYNTHETIC_PILOT) syntheticMeasurements(context) else read(context, background, extended, store)
        val (entries, metrics, observations) = batch
        val empty = entries.isEmpty() && metrics.isEmpty() && observations.isEmpty()
        if (empty && batch.nextThrough == null) return@withLock SyncResult.EMPTY
        val content = JSONArray((entries + metrics).map { row ->
            listOf(row.getString("local_date"), row.optString("metric", "steps"),
                row.opt("steps") ?: row.opt("value"), row.optString("origin_package"), row.optString("measured_at"))
        }).toString() + JSONArray(observations).toString()
        if (store.token() != token) return@withLock SyncResult.LINK
        val unchanged = !extended && store.acknowledged() == store.digest(content)
        // Even an unchanged sync checks that the account still authorizes this phone.
        val dates = (entries + metrics).map { it.getString("local_date") }.distinct().sorted()
        val chunks = if (unchanged || dates.isEmpty()) listOf(emptyList()) else dates.chunked(7)
        var response = 200
        for (chunk in chunks) {
            if (store.token() != token) return@withLock SyncResult.LINK
            val payload = JSONObject().put("entries", JSONArray(entries.filter { it.getString("local_date") in chunk }))
            val metricRows = metrics.filter { it.getString("local_date") in chunk }
            if (metricRows.isNotEmpty()) payload.put("metrics", JSONArray(metricRows))
            response = withContext(Dispatchers.IO) { PhoneApi.request("PUT", payload, token) }
            if (response != 200) break
        }
        if (!unchanged && response == 200) for (rows in observations.chunked(12)) {
            if (store.token() != token) return@withLock SyncResult.LINK
            val payload = JSONObject().put("entries", JSONArray()).put("observations", JSONArray(rows))
            response = withContext(Dispatchers.IO) { PhoneApi.request("PUT", payload, token) }
            if (response != 200) break
        }
        if (store.token() != token) return@withLock SyncResult.LINK
        when (response) {
            200 -> {
                if (batch.historySelection != null && batch.nextThrough != null)
                    store.markHistoryThrough(batch.historySelection, batch.nextThrough.toString())
                if (!extended) store.markAcknowledged(content)
                if (!unchanged && !empty) store.markUploaded()
                if (unchanged) SyncResult.UNCHANGED else if (empty) SyncResult.EMPTY else SyncResult.SAVED
            }
            401 -> {
                store.clear()
                SyncResult.LINK
            }
            else -> failedUpload(response)
        }
    }
}
