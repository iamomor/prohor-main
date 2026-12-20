package org.prohor.sync

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.text.InputType
import android.widget.Button
import android.widget.CheckBox
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.HealthConnectFeatures
import androidx.health.connect.client.PermissionController
import androidx.lifecycle.lifecycleScope
import androidx.work.*
import java.io.IOException
import java.text.DateFormat
import java.util.Date
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject

class MainActivity : ComponentActivity() {
    private lateinit var status: TextView
    private lateinit var code: EditText
    private lateinit var store: LinkStore
    private var running = false
    private lateinit var metricOptions: Map<Measurement, CheckBox>
    private lateinit var earlierDays: CheckBox
    private val historical = registerForActivityResult(PermissionController.createRequestPermissionResultContract()) { grants ->
        if (StepSync.historyRead in grants) sync(extended = true)
        else status.text = "Older history permission was denied. Sync now still uses recent data. • পুরোনো তথ্যের অনুমতি মেলেনি। সাম্প্রতিক তথ্য সিঙ্ক করা যাবে।"
    }
    private val permissions = registerForActivityResult(PermissionController.createRequestPermissionResultContract()) { grants ->
        val chosen = Measurement.selected(this)
        val allowed = chosen.count { it.permission in grants }
        status.text = when (allowed) {
            0 -> "No measurements allowed • কোনো মাপের অনুমতি নেই"
            chosen.size -> "Selected measurements allowed • বেছে নেওয়া মাপের অনুমতি আছে"
            else -> "Some measurements allowed. Sync uses those only. • শুধু অনুমতি দেওয়া মাপ সিঙ্ক হবে।"
        }
    }
    private val background = registerForActivityResult(PermissionController.createRequestPermissionResultContract()) { grants ->
        if (StepSync.backgroundRead !in grants || store.token() == null) {
            status.text = "Background permission needed • পটভূমির অনুমতি দরকার"
            return@registerForActivityResult
        }
        runAction {
            val granted = HealthConnectClient.getOrCreate(this).permissionController.getGrantedPermissions()
            if (Measurement.selected(this).none { it.permission in granted }) {
                return@runAction "Allow at least one selected measurement first • আগে বেছে নেওয়া অন্তত একটি মাপের অনুমতি দিন"
            }
            val work = PeriodicWorkRequestBuilder<SyncWorker>(60, TimeUnit.MINUTES)
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS).build()
            WorkManager.getInstance(this).enqueueUniquePeriodicWork("prohor-steps", ExistingPeriodicWorkPolicy.KEEP, work)
            "Auto sync scheduled. Android may delay it. • স্বয়ংক্রিয় সিঙ্ক চালু। অ্যান্ড্রয়েড দেরি করতে পারে।"
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        store = LinkStore(this)
        val panel = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(32, 40, 32, 40) }
        fun text(value: String) = TextView(this).apply { text = value; textSize = 17f; panel.addView(this) }
        fun action(value: String, block: () -> Unit) = Button(this).apply {
            text = value
            setOnClickListener { block() }
            panel.addView(this)
        }
        text("PROHOR Sync • প্রহর সিঙ্ক").textSize = 24f
        text("Keep your watch connected to this Android phone. Choose what to send from Health Connect to Jibonrekha.\nঘড়ি এই অ্যান্ড্রয়েড ফোনের সঙ্গে যুক্ত রাখুন। হেলথ কানেক্ট থেকে জীবনরেখায় কী পাঠাবেন বেছে নিন।")
        status = text("Ready • প্রস্তুত")
        if (BuildConfig.SYNTHETIC_PILOT) {
            text("Review build. Sync sends synthetic measurements only. • পরীক্ষামূলক সংস্করণ। শুধু নমুনা মাপ পাঠানো হবে।")
            WorkManager.getInstance(this).cancelUniqueWork("prohor-steps")
        }
        action("Open PROHOR • প্রহর খুলুন") {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(BuildConfig.PROHOR_ORIGIN + "/app/jibonrekha?area=wellbeing#phone-sync")))
        }
        val codeLabel = text("One-time code from Jibonrekha • জীবনরেখার একবারের কোড")
        code = EditText(this).apply {
            id = android.view.View.generateViewId()
            hint = "One-time code • একবারের কোড"
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD
            isSingleLine = true
            panel.addView(this)
        }
        codeLabel.labelFor = code.id
        action("Link account • অ্যাকাউন্ট যুক্ত করুন") {
            val ticket = code.text.toString().trim()
            if (!ticket.matches(Regex("[A-Za-z0-9_-]{43}"))) status.text = "Enter a valid link code • সঠিক কোড লিখুন"
            else runAction {
                val token = PhoneApi.token()
                val reply = withContext(Dispatchers.IO) {
                    PhoneApi.request("POST", JSONObject().put("action", "redeem").put("code", ticket).put("token", token))
                }
                if (reply == 200) {
                    store.save(token)
                    code.text.clear()
                    "Account linked • অ্যাকাউন্ট যুক্ত হয়েছে"
                } else "Link failed or expired • কোড কাজ করেনি বা মেয়াদ শেষ"
            }
        }
        text("Choose measurements you want to share • যে মাপগুলো পাঠাবেন বেছে নিন")
        val selected = Measurement.selected(this)
        metricOptions = Measurement.entries.filter { !BuildConfig.SYNTHETIC_PILOT || it != Measurement.PRESSURE }.associateWith { metric ->
            CheckBox(this).apply {
                text = metric.label
                isChecked = metric in selected
                minHeight = (48 * resources.displayMetrics.density).toInt()
                panel.addView(this)
            }
        }
        earlierDays = CheckBox(this).apply {
            text = "Include up to 30 days when using Sync now • এখন সিঙ্ক করলে সর্বোচ্চ ৩০ দিন অন্তর্ভুক্ত করুন"
            isChecked = Measurement.includeEarlierDays(this@MainActivity)
            minHeight = (48 * resources.displayMetrics.density).toInt()
            panel.addView(this)
        }
        metricOptions.values.forEach { option -> option.setOnCheckedChangeListener { _, _ -> rememberChoices() } }
        earlierDays.setOnCheckedChangeListener { _, _ -> rememberChoices() }
        action("Allow selected measurements • বেছে নেওয়া মাপের অনুমতি দিন") {
            val chosen = rememberChoices()
            if (chosen.isEmpty()) status.text = "Choose a measurement first • আগে একটি মাপ বেছে নিন"
            else if (BuildConfig.SYNTHETIC_PILOT) status.text = "Synthetic tests need no health access • নমুনার জন্য স্বাস্থ্যতথ্যের অনুমতি লাগে না"
            else if (!BuildConfig.REAL_DATA_ENABLED) status.text = "Health access is disabled for this build • এই সংস্করণে স্বাস্থ্যতথ্যের অনুমতি বন্ধ"
            else if (HealthConnectClient.getSdkStatus(this) == HealthConnectClient.SDK_AVAILABLE) permissions.launch(chosen.map { it.permission }.toSet())
            else status.text = "Install or update Health Connect in Google Play • হেলথ কানেক্ট হালনাগাদ করুন"
        }
        action("Sync now • এখন সিঙ্ক করুন") { sync() }
        if (BuildConfig.REAL_DATA_ENABLED) action("Sync an earlier week • আগের এক সপ্তাহ সিঙ্ক করুন") {
            if (store.token() == null) status.text = "Link PROHOR first • আগে প্রহর যুক্ত করুন"
            else if (HealthConnectClient.getSdkStatus(this) != HealthConnectClient.SDK_AVAILABLE ||
                HealthConnectClient.getOrCreate(this).features.getFeatureStatus(HealthConnectFeatures.FEATURE_READ_HEALTH_DATA_HISTORY) !=
                HealthConnectFeatures.FEATURE_STATUS_AVAILABLE) {
                status.text = "This Android version only supports recent sync • এই অ্যান্ড্রয়েডে শুধু সাম্প্রতিক তথ্য সিঙ্ক করা যায়"
            } else lifecycleScope.launch {
                val granted = HealthConnectClient.getOrCreate(this@MainActivity).permissionController.getGrantedPermissions()
                if (StepSync.historyRead in granted) sync(extended = true) else historical.launch(setOf(StepSync.historyRead))
            }
        }
        action("Enable auto sync • স্বয়ংক্রিয় সিঙ্ক") {
            if (BuildConfig.SYNTHETIC_PILOT) status.text = "Use Sync now for synthetic tests • নমুনার জন্য এখন সিঙ্ক করুন চাপুন"
            else if (!BuildConfig.REAL_DATA_ENABLED || store.token() == null) status.text = "Link an enabled PROHOR account first • আগে চালু প্রহর অ্যাকাউন্ট যুক্ত করুন"
            else if (rememberChoices().isEmpty()) status.text = "Choose a measurement first • আগে একটি মাপ বেছে নিন"
            else if (HealthConnectClient.getSdkStatus(this) == HealthConnectClient.SDK_AVAILABLE &&
                HealthConnectClient.getOrCreate(this).features.getFeatureStatus(HealthConnectFeatures.FEATURE_READ_HEALTH_DATA_IN_BACKGROUND) ==
                HealthConnectFeatures.FEATURE_STATUS_AVAILABLE) background.launch(setOf(StepSync.backgroundRead))
            else status.text = "Auto sync unavailable. Use Sync now. • এখন সিঙ্ক করুন।"
        }
        action("Stop auto sync • স্বয়ংক্রিয় সিঙ্ক বন্ধ করুন") {
            WorkManager.getInstance(this).cancelUniqueWork("prohor-steps")
            status.text = "Auto sync stopped • স্বয়ংক্রিয় সিঙ্ক বন্ধ"
        }
        action("Disconnect • সংযোগ বিচ্ছিন্ন করুন") {
            WorkManager.getInstance(this).cancelUniqueWork("prohor-steps")
            runAction {
                val token = store.token()
                val stopped = withContext(Dispatchers.IO) {
                    token == null || runCatching { PhoneApi.request("DELETE", token = token) == 200 }.getOrDefault(false)
                }
                store.clear()
                if (stopped) "Disconnected • বিচ্ছিন্ন হয়েছে" else "Stopped here. Revoke the link in PROHOR. • প্রহরে সংযোগ প্রত্যাহার করুন।"
            }
        }
        setContentView(ScrollView(this).apply { addView(panel) })
    }

    override fun onStart() {
        super.onStart()
        if (store.token() == null) return
        val last = store.lastSync()
        if (last > 0) status.text = "Last upload • শেষ সিঙ্ক: " + DateFormat.getDateTimeInstance().format(Date(last))
    }

    private fun rememberChoices(): Set<Measurement> {
        val chosen = metricOptions.filterValues { it.isChecked }.keys
        Measurement.remember(this, chosen, earlierDays.isChecked)
        return chosen
    }

    private fun sync(extended: Boolean = false) = runAction {
        if (rememberChoices().isEmpty()) return@runAction "Choose a measurement first • আগে একটি মাপ বেছে নিন"
        when (StepSync.sync(this, extended = extended)) {
            "saved" -> "Measurements saved • মাপ সংরক্ষিত হয়েছে"
            "empty" -> "No selected measurements found for these dates • এই তারিখে বেছে নেওয়া মাপ পাওয়া যায়নি"
            "unchanged" -> "No changes to upload • নতুন পরিবর্তন নেই"
            "link" -> "Link this phone to PROHOR • প্রহরের সঙ্গে ফোন যুক্ত করুন"
            "retry" -> "Server unavailable. Try again. • পরে চেষ্টা করুন।"
            else -> "Sync failed • সিঙ্ক করা যায়নি"
        }
    }

    private fun runAction(block: suspend () -> String) {
        if (running) return
        running = true
        status.text = "Working… • কাজ চলছে…"
        lifecycleScope.launch {
            try { status.text = block() }
            catch (cancelled: CancellationException) { throw cancelled }
            catch (_: SecurityException) { status.text = "Allow at least one selected measurement • বেছে নেওয়া অন্তত একটি মাপের অনুমতি দিন" }
            catch (_: IOException) { status.text = "Connection unavailable. Try sync again when online. • সংযোগ হলে আবার চেষ্টা করুন।" }
            catch (_: Exception) { status.text = "Action unavailable • এ কাজটি এখন করা যাচ্ছে না" }
            finally { running = false }
        }
    }
}

class SyncWorker(context: android.content.Context, parameters: WorkerParameters) : CoroutineWorker(context, parameters) {
    override suspend fun doWork(): Result = try {
        when (StepSync.sync(applicationContext, background = true)) {
            "retry" -> if (runAttemptCount < 3) Result.retry() else Result.failure()
            "link", "error" -> {
                WorkManager.getInstance(applicationContext).cancelUniqueWork("prohor-steps")
                Result.failure()
            }
            else -> Result.success()
        }
    } catch (_: SecurityException) {
        WorkManager.getInstance(applicationContext).cancelUniqueWork("prohor-steps")
        Result.failure()
    } catch (_: IOException) {
        if (runAttemptCount < 3) Result.retry() else Result.failure()
    }
}
