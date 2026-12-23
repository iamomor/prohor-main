package org.prohor.sync

import android.content.Context
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.aggregate.AggregateMetric
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.DistanceRecord
import androidx.health.connect.client.records.BloodPressureRecord
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.HeartRateRecord
import androidx.health.connect.client.records.OxygenSaturationRecord
import androidx.health.connect.client.records.RestingHeartRateRecord
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.request.AggregateRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import java.time.Instant
import kotlin.math.round
import org.json.JSONObject

enum class Measurement(val key: String, val label: String, val permission: String) {
    STEPS("steps", "Steps • পদক্ষেপ", HealthPermission.getReadPermission(StepsRecord::class)),
    HEART("heart_average", "Heart rate • হৃদ্‌স্পন্দন", HealthPermission.getReadPermission(HeartRateRecord::class)),
    RESTING("resting_heart", "Resting heart rate • বিশ্রামকালীন হৃদ্‌স্পন্দন", HealthPermission.getReadPermission(RestingHeartRateRecord::class)),
    SLEEP("sleep", "Sleep • ঘুম", HealthPermission.getReadPermission(SleepSessionRecord::class)),
    OXYGEN("oxygen_saturation", "Blood oxygen (SpO₂) • রক্তে অক্সিজেন (SpO₂)", HealthPermission.getReadPermission(OxygenSaturationRecord::class)),
    DISTANCE("distance", "Distance • দূরত্ব", HealthPermission.getReadPermission(DistanceRecord::class)),
    EXERCISE("exercise", "Exercise duration • ব্যায়ামের সময়", HealthPermission.getReadPermission(ExerciseSessionRecord::class)),
    PRESSURE("blood_pressure", "Blood pressure • রক্তচাপ", HealthPermission.getReadPermission(BloodPressureRecord::class));

    companion object {
        fun selected(context: Context): Set<Measurement> {
            val keys = preferences(context).getStringSet("measurements", setOf(STEPS.key)).orEmpty()
            return entries.filterTo(mutableSetOf()) { it.key in keys }
        }

        fun remember(context: Context, selection: Set<Measurement>, includeEarlierDays: Boolean) {
            preferences(context).edit()
                .putStringSet("measurements", selection.map { it.key }.toSet())
                .putBoolean("earlier_days", includeEarlierDays).apply()
        }

        fun includeEarlierDays(context: Context) = preferences(context).getBoolean("earlier_days", false)
        private fun preferences(context: Context) = context.getSharedPreferences("phone_sync_choices", Context.MODE_PRIVATE)
    }
}

internal data class MeasurementValue(val value: Number, val origin: String?, val measuredAt: Instant? = null)

private suspend fun <T : Any> HealthConnectClient.total(
    metric: AggregateMetric<T>, time: TimeRangeFilter, number: (T) -> Number,
): MeasurementValue? {
    val result = aggregate(AggregateRequest(setOf(metric), timeRangeFilter = time))
    return result[metric]?.let { MeasurementValue(number(it), result.dataOrigins.singleOrNull()?.packageName) }
}

internal suspend fun HealthConnectClient.measurement(type: Measurement, time: TimeRangeFilter): MeasurementValue? = when (type) {
    Measurement.STEPS -> total(StepsRecord.COUNT_TOTAL, time) { it }
    Measurement.HEART -> total(HeartRateRecord.BPM_AVG, time) { it }
    Measurement.SLEEP -> total(SleepSessionRecord.SLEEP_DURATION_TOTAL, time) { it.toMinutes() }
    Measurement.DISTANCE -> total(DistanceRecord.DISTANCE_TOTAL, time) { round(it.inMeters) }
    Measurement.EXERCISE -> total(ExerciseSessionRecord.EXERCISE_DURATION_TOTAL, time) { it.toMinutes() }
    Measurement.PRESSURE -> null
    Measurement.RESTING -> readRecords(ReadRecordsRequest(
        RestingHeartRateRecord::class, time, ascendingOrder = false, pageSize = 1,
    )).records.firstOrNull()?.let { MeasurementValue(it.beatsPerMinute, it.metadata.dataOrigin.packageName, it.time) }
    Measurement.OXYGEN -> readRecords(ReadRecordsRequest(
        OxygenSaturationRecord::class, time, ascendingOrder = false, pageSize = 1,
    )).records.firstOrNull()?.let { MeasurementValue(it.percentage.value, it.metadata.dataOrigin.packageName, it.time) }
}

internal fun MeasurementValue.row(type: Measurement, date: String, readAt: Instant): JSONObject? {
    val bounds = when (type) {
        Measurement.STEPS -> 0.0..200_000.0
        Measurement.HEART, Measurement.RESTING -> 1.0..300.0
        Measurement.SLEEP, Measurement.EXERCISE -> 0.0..1_440.0
        Measurement.OXYGEN -> 0.0..100.0
        Measurement.DISTANCE -> 0.0..1_000_000.0
        Measurement.PRESSURE -> return null
    }
    if (value.toDouble() !in bounds) return null
    val source = origin?.replace(Regex("^com[.]android[.]healthconnect[.]phone[.][A-Za-z0-9_.]+$"), "com.android.healthconnect.phone")
        ?.takeIf { it.length <= 200 && it.matches(Regex("[A-Za-z0-9_]+(?:[.][A-Za-z0-9_]+)+")) }
    return JSONObject().put("local_date", date).put("origin_package", source ?: JSONObject.NULL).put("read_at", readAt.toString())
        .apply {
            if (type == Measurement.STEPS) put("steps", value.toLong())
            else put("metric", type.key).put("value", value).put("measured_at", measuredAt?.toString() ?: JSONObject.NULL)
        }
}
