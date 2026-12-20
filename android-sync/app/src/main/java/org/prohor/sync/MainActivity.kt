package org.prohor.sync

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.text.InputType
import android.view.View
import android.widget.Button
import android.widget.CheckBox
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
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
    private lateinit var linkStatus: TextView
    private lateinit var lastUpload: TextView
    private lateinit var permissionStatus: TextView
    private lateinit var code: EditText
    private lateinit var store: LinkStore
    private var running = false
    private lateinit var metricOptions: Map<Measurement, CheckBox>
    private lateinit var earlierDays: CheckBox
    private var verifiedToken: String? = null
    private var pendingConsentToken: String? = null
    private var grantedPermissions = emptySet<String>()
    private val historical = registerForActivityResult(PermissionController.createRequestPermissionResultContract()) { grants ->
        if (StepSync.historyRead in grants) sync(extended = true)
        else status.text = "Older history permission was denied. Sync now still uses recent data. • পুরোনো তথ্যের অনুমতি মেলেনি। সাম্প্রতিক তথ্য সিঙ্ক করা যাবে।"
    }
    private val permissions = registerForActivityResult(PermissionController.createRequestPermissionResultContract()) {
        val token = pendingConsentToken ?: return@registerForActivityResult
        pendingConsentToken = null
        runAction { confirmHealthConsent(token) }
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
        if (store.token() == null) WorkManager.getInstance(this).cancelUniqueWork("prohor-steps")
        fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()
        val panel = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(16), dp(20), dp(16), dp(20)) }
        fun text(value: String) = TextView(this).apply { text = value; textSize = 17f; panel.addView(this) }
        fun action(value: String, block: () -> Unit) = Button(this).apply {
            text = value
            isAllCaps = false
            setOnClickListener { block() }
            panel.addView(this)
        }
        text("PROHOR Sync • প্রহর সিঙ্ক").textSize = 24f
        text("Server • সার্ভার: ${BuildConfig.PROHOR_ORIGIN}").textSize = 15f
        text("Version • সংস্করণ: ${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})").textSize = 15f
        linkStatus = text("")
        lastUpload = text("")
        text("Keep your watch connected to this Android phone. Choose what to send from Health Connect to Jibonrekha.\nঘড়ি এই অ্যান্ড্রয়েড ফোনের সঙ্গে যুক্ত রাখুন। হেলথ কানেক্ট থেকে জীবনরেখায় কী পাঠাবেন বেছে নিন।")
        status = text("Ready • প্রস্তুত").apply { accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE }
        if (BuildConfig.SYNTHETIC_PILOT) {
            text("Review build. Sync sends synthetic measurements only. • পরীক্ষামূলক সংস্করণ। শুধু নমুনা মাপ পাঠানো হবে।")
            WorkManager.getInstance(this).cancelUniqueWork("prohor-steps")
        } else if (BuildConfig.REAL_DATA_ENABLED) {
            text("Sync requires your Health Connect permission. Available measurements depend on what your watch app shares. • সিঙ্কের জন্য হেলথ কানেক্টের অনুমতি প্রয়োজন। কোন মাপ পাওয়া যাবে তা ঘড়ির অ্যাপ কী শেয়ার করে তার ওপর নির্ভর করে।")
        }
        action("Open PROHOR • প্রহর খুলুন") {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(BuildConfig.PROHOR_ORIGIN + "/app/jibonrekha?area=wellbeing#phone-sync")))
        }
        if (BuildConfig.REAL_DATA_ENABLED) action("Check account link • অ্যাকাউন্টের সংযোগ যাচাই করুন") {
            runAction {
                val token = store.token() ?: return@runAction linkNeeded
                verifyServerLink(token) ?: "Server confirmed this phone link • সার্ভার এই ফোনের সংযোগ নিশ্চিত করেছে"
            }
        }
        val codeLabel = text("One-time code from Jibonrekha • জীবনরেখার একবারের কোড")
        code = EditText(this).apply {
            id = android.view.View.generateViewId()
            hint = "One-time code • একবারের কোড"
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
            isSaveEnabled = false
            importantForAutofill = View.IMPORTANT_FOR_AUTOFILL_NO
            isSingleLine = true
            panel.addView(this)
        }
        codeLabel.labelFor = code.id
        action("Link account • অ্যাকাউন্ট যুক্ত করুন") {
            when (val ticket = parseLinkInput(code.text.toString(), BuildConfig.PROHOR_ORIGIN)) {
                LinkInput.Invalid -> status.text = "Paste the one-time code from Jibonrekha. • জীবনরেখার একবারের কোড পেস্ট করুন।"
                LinkInput.WrongServer -> status.text = "This code belongs to a different server. Tap Open PROHOR for a new code. • এই কোডটি অন্য সার্ভারের। প্রহর খুলে নতুন কোড নিন।"
                is LinkInput.Ticket -> link(ticket)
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
        permissionStatus = text("")
        metricOptions.values.forEach { option -> option.setOnCheckedChangeListener { _, _ -> rememberChoices(); refreshSummary() } }
        earlierDays.setOnCheckedChangeListener { _, _ -> rememberChoices() }
        action("Allow selected measurements • বেছে নেওয়া মাপের অনুমতি দিন") {
            val chosen = rememberChoices()
            if (chosen.isEmpty()) status.text = "Choose a measurement first • আগে একটি মাপ বেছে নিন"
            else if (BuildConfig.SYNTHETIC_PILOT) status.text = "Synthetic tests need no health access • নমুনার জন্য স্বাস্থ্যতথ্যের অনুমতি লাগে না"
            else if (!BuildConfig.REAL_DATA_ENABLED) status.text = "Health access is disabled for this build • এই সংস্করণে স্বাস্থ্যতথ্যের অনুমতি বন্ধ"
            else if (store.token() == null) status.text = "Link PROHOR first • আগে প্রহর যুক্ত করুন"
            else if (HealthConnectClient.getSdkStatus(this) == HealthConnectClient.SDK_AVAILABLE) runAction {
                val token = store.token() ?: return@runAction linkNeeded
                verifyServerLink(token)?.let { return@runAction it }
                grantedPermissions = HealthConnectClient.getOrCreate(this@MainActivity).permissionController.getGrantedPermissions()
                val missing = chosen.map { it.permission }.toSet() - grantedPermissions
                if (missing.isEmpty()) confirmHealthConsent(token)
                else {
                    pendingConsentToken = token
                    permissions.launch(missing)
                    "Choose permissions in Health Connect • হেলথ কানেক্টে অনুমতি বেছে নিন"
                }
            }
            else status.text = "Install or update Health Connect in Google Play • হেলথ কানেক্ট হালনাগাদ করুন"
        }
        action("Sync now • এখন সিঙ্ক করুন") { sync() }
        if (BuildConfig.REAL_DATA_ENABLED) action("Sync an earlier week • আগের এক সপ্তাহ সিঙ্ক করুন") {
            if (store.token() == null) status.text = "Link PROHOR first • আগে প্রহর যুক্ত করুন"
            else if (!store.hasHealthConsent()) status.text = consentNeeded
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
            else if (!store.hasHealthConsent()) status.text = consentNeeded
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
        setContentView(ScrollView(this).apply {
            addView(panel)
            ViewCompat.setOnApplyWindowInsetsListener(this) { view, windowInsets ->
                val safe = windowInsets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
                val keyboard = windowInsets.getInsets(WindowInsetsCompat.Type.ime())
                view.setPadding(safe.left, safe.top, safe.right, maxOf(safe.bottom, keyboard.bottom))
                windowInsets
            }
        })
    }

    override fun onStart() {
        super.onStart()
        refreshSummary()
        if (BuildConfig.REAL_DATA_ENABLED && HealthConnectClient.getSdkStatus(this) == HealthConnectClient.SDK_AVAILABLE) {
            lifecycleScope.launch {
                grantedPermissions = runCatching {
                    HealthConnectClient.getOrCreate(this@MainActivity).permissionController.getGrantedPermissions()
                }.getOrDefault(emptySet())
                refreshSummary()
            }
        }
    }

    private suspend fun verifyServerLink(token: String): String? {
        val response = withContext(Dispatchers.IO) { PhoneApi.verifyLink(token) }
        if (store.token() != token) return linkNeeded
        verifiedToken = token.takeIf { response == 200 }
        if (response == 401) store.clear()
        return when (response) {
            200 -> null
            401 -> linkNeeded
            403 -> "Health sync is unavailable for this account or server • এই অ্যাকাউন্ট বা সার্ভারে স্বাস্থ্য সিঙ্ক চালু নেই"
            else -> "Could not verify the link. Try again. • সংযোগ যাচাই করা যায়নি। আবার চেষ্টা করুন।"
        }
    }

    private suspend fun confirmHealthConsent(token: String): String {
        grantedPermissions = HealthConnectClient.getOrCreate(this).permissionController.getGrantedPermissions()
        val chosen = Measurement.selected(this)
        val allowed = chosen.count { it.permission in grantedPermissions }
        if (allowed == 0) return "No selected measurements are allowed • বেছে নেওয়া কোনো মাপের অনুমতি নেই"
        if (!store.allowHealthSync(token)) return linkNeeded
        return "Ready to sync $allowed of ${chosen.size} selected types. Tap Sync now. • বেছে নেওয়া ${chosen.size} ধরনের মধ্যে $allowed ধরনের মাপ সিঙ্ক করা যাবে। এখন সিঙ্ক করুন চাপুন।"
    }

    private fun refreshSummary() {
        val token = store.token()
        val linked = token != null
        linkStatus.text = when {
            !linked -> "Phone unlinked • ফোন যুক্ত নেই"
            verifiedToken == token -> "Server confirmed this phone link • সার্ভার এই ফোনের সংযোগ নিশ্চিত করেছে"
            else -> "Link saved on this phone. Check account link to verify. • এই ফোনে সংযোগ সংরক্ষিত। অ্যাকাউন্টের সংযোগ যাচাই করুন।"
        }
        if (BuildConfig.REAL_DATA_ENABLED) {
            val chosen = Measurement.selected(this)
            val allowed = chosen.count { it.permission in grantedPermissions }
            val consent = if (store.hasHealthConsent()) "Sync allowed for this link • এই সংযোগে সিঙ্কের অনুমতি আছে"
                else "Sync needs your consent for this link • এই সংযোগে সিঙ্কের জন্য আপনার সম্মতি প্রয়োজন"
            permissionStatus.text = "$allowed of ${chosen.size} selected types allowed by Android • বেছে নেওয়া ${chosen.size} ধরনের মধ্যে $allowed ধরনের মাপে অ্যান্ড্রয়েডের অনুমতি আছে\n$consent"
        }
        val last = store.lastSync()
        lastUpload.text = if (linked && last > 0) {
            "Last successful upload • শেষ সফল আপলোড: " + DateFormat.getDateTimeInstance().format(Date(last))
        } else "No successful upload on this link • এই সংযোগে এখনও সফল আপলোড হয়নি"
    }

    private fun link(ticket: LinkInput.Ticket) = runAction {
        val token = PhoneApi.token()
        val reply = withContext(Dispatchers.IO) {
            PhoneApi.request("POST", JSONObject().put("action", "redeem").put("code", ticket.value).put("token", token))
        }
        when (linkResult(reply, ticket.hasServer)) {
            LinkResult.LINKED -> {
                WorkManager.getInstance(this).cancelUniqueWork("prohor-steps")
                store.save(token)
                verifiedToken = token
                code.text.clear()
                "Account linked • অ্যাকাউন্ট যুক্ত হয়েছে"
            }
            LinkResult.EXPIRED_OR_USED -> "This code expired, was used, or is invalid. Get a new code. • কোডের মেয়াদ শেষ, কোডটি ব্যবহৃত হয়েছে অথবা সঠিক নয়। নতুন কোড নিন।"
            LinkResult.UNRECOGNIZED -> "This server did not accept the code. It may be expired, used, or from a different server. Tap Open PROHOR for a new code. • এই সার্ভার কোডটি গ্রহণ করেনি। মেয়াদ শেষ, আগেই ব্যবহৃত অথবা অন্য সার্ভারের হতে পারে। নতুন কোডের জন্য প্রহর খুলুন।"
            LinkResult.UNAUTHORIZED -> "The server refused linking. Sign in as a mother in Jibonrekha and get a new code. • সার্ভার সংযোগের অনুমতি দেয়নি। জীবনরেখায় মা হিসেবে সাইন ইন করে নতুন কোড নিন।"
            LinkResult.RETRY -> "The server is busy or unavailable. Try again, then get a new code if needed. • সার্ভার ব্যস্ত বা এখন পাওয়া যাচ্ছে না। আবার চেষ্টা করুন। প্রয়োজনে নতুন কোড নিন।"
            LinkResult.UNAVAILABLE -> "Linking is unavailable at the server shown above. • উপরের সার্ভারে এখন সংযোগ করা যায় না।"
            LinkResult.REJECTED -> "The server rejected this link request. Get a new code. • সার্ভার সংযোগের অনুরোধ গ্রহণ করেনি। নতুন কোড নিন।"
        }
    }

    private fun rememberChoices(): Set<Measurement> {
        val chosen = metricOptions.filterValues { it.isChecked }.keys
        Measurement.remember(this, chosen, earlierDays.isChecked)
        return chosen
    }

    private fun sync(extended: Boolean = false) = runAction {
        if (rememberChoices().isEmpty()) return@runAction "Choose a measurement first • আগে একটি মাপ বেছে নিন"
        when (StepSync.sync(this, extended = extended)) {
            SyncResult.SAVED -> "Measurements saved • মাপ সংরক্ষিত হয়েছে"
            SyncResult.EMPTY -> "No selected measurements found for these dates. Check what your watch app exports. • এই তারিখে বেছে নেওয়া মাপ পাওয়া যায়নি। ঘড়ির অ্যাপ কী শেয়ার করে দেখুন।"
            SyncResult.UNCHANGED -> "No changes to upload • নতুন পরিবর্তন নেই"
            SyncResult.LINK -> "The phone link is missing or expired. Get a new code from PROHOR. • ফোনের সংযোগ নেই বা মেয়াদ শেষ। প্রহর থেকে নতুন কোড নিন।"
            SyncResult.CONSENT -> consentNeeded
            SyncResult.HEALTH_CONNECT_UNAVAILABLE -> "Install or update Health Connect before syncing. • সিঙ্কের আগে হেলথ কানেক্ট ইনস্টল বা হালনাগাদ করুন।"
            SyncResult.RETRY -> "Server unavailable. Try again. • পরে আবার চেষ্টা করুন।"
            SyncResult.REJECTED -> "The server rejected the upload. Check your account link and date selection. • সার্ভার আপলোড গ্রহণ করেনি। অ্যাকাউন্টের সংযোগ ও বেছে নেওয়া তারিখ দেখুন।"
            SyncResult.ERROR -> "Sync is unavailable in this build • এই সংস্করণে সিঙ্ক করা যায় না"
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
            catch (_: IOException) { status.text = "Could not reach the server. Check your internet connection and try again. • সার্ভারে পৌঁছানো যায়নি। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।" }
            catch (_: Exception) { status.text = "Action unavailable • এ কাজটি এখন করা যাচ্ছে না" }
            finally { running = false; refreshSummary() }
        }
    }

    private val consentNeeded = "Allow selected measurements on this link before syncing. • সিঙ্কের আগে এই সংযোগের জন্য বেছে নেওয়া মাপের অনুমতি দিন।"
    private val linkNeeded = "The server link is missing or expired. Get a new code from PROHOR. • সার্ভারে সংযোগ নেই বা মেয়াদ শেষ। প্রহর থেকে নতুন কোড নিন।"
}

class SyncWorker(context: android.content.Context, parameters: WorkerParameters) : CoroutineWorker(context, parameters) {
    override suspend fun doWork(): Result = try {
        when (StepSync.sync(applicationContext, background = true)) {
            SyncResult.RETRY -> if (runAttemptCount < 3) Result.retry() else Result.failure()
            SyncResult.LINK, SyncResult.CONSENT, SyncResult.ERROR, SyncResult.REJECTED, SyncResult.HEALTH_CONNECT_UNAVAILABLE -> {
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
