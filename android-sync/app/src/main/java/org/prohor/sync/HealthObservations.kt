package org.prohor.sync

import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.records.BloodPressureRecord
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.Record
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import java.time.Instant
import java.time.LocalDate
import kotlin.reflect.KClass
import org.json.JSONArray
import org.json.JSONObject

internal suspend fun HealthConnectClient.observations(
    selected: List<Measurement>, day: LocalDate, start: Instant, end: Instant, store: LinkStore,
): List<JSONObject> {
    suspend fun <T : Record> read(type: KClass<T>, from: Instant): List<T> {
        val rows = mutableListOf<T>()
        var next: String? = null
        repeat(12) {
            val page = readRecords(ReadRecordsRequest(type, TimeRangeFilter.between(from, end), pageSize = 100, pageToken = next))
            rows.addAll(page.records)
            next = page.pageToken
            if (next == null) return rows
        }
        error("Incomplete Health Connect observation page")
    }
    fun row(kind: String, record: Record, at: Instant) = JSONObject()
        .put("record_key", store.digest(record.metadata.id).trimEnd('=').replace('+', '-').replace('/', '_'))
        .put("kind", kind).put("local_date", day.toString()).put("observed_at", at.toString())
        .put("origin_package", record.metadata.dataOrigin.packageName)
        .put("source_revision", record.metadata.lastModifiedTime.toString())
    val rows = mutableListOf<JSONObject>()
    if (Measurement.PRESSURE in selected) {
        for (record in read(BloodPressureRecord::class, start)) {
            val upper = record.systolic.inMillimetersOfMercury
            val lower = record.diastolic.inMillimetersOfMercury
            if (upper !in 20.0..400.0 || lower !in 10.0..300.0 || upper <= lower || record.time < start || record.time >= end) continue
            rows += row("blood_pressure", record, record.time).put("value", upper).put("secondary", lower)
        }
    }
    if (Measurement.SLEEP in selected) {
        val lookback = day.minusDays(1).atStartOfDay(StepSync.dhaka).toInstant()
        for (record in read(SleepSessionRecord::class, lookback)) {
            if (record.endTime < start || record.endTime >= end || record.startTime >= record.endTime) continue
            val stages = record.stages.filter { it.startTime >= record.startTime && it.endTime <= record.endTime && it.endTime > it.startTime }
            rows += row("sleep_session", record, record.endTime).put("started_at", record.startTime.toString())
                .put("ended_at", record.endTime.toString()).put("stages", JSONArray(stages.map {
                    JSONObject().put("stage", it.stage).put("start", it.startTime.toString()).put("end", it.endTime.toString())
                }))
        }
    }
    if (Measurement.EXERCISE in selected) {
        for (record in read(ExerciseSessionRecord::class, start)) {
            if (record.startTime < start || record.startTime >= end || record.endTime > Instant.now()) continue
            rows += row("exercise_session", record, record.startTime).put("started_at", record.startTime.toString())
                .put("ended_at", record.endTime.toString()).put("exercise_type", record.exerciseType)
        }
    }
    return rows.distinctBy { it.getString("kind") + ":" + it.getString("record_key") }
}
