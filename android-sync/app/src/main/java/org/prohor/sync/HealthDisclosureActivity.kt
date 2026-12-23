package org.prohor.sync

import android.app.Activity
import android.os.Bundle
import android.widget.TextView

class HealthDisclosureActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(TextView(this).apply {
            setPadding(32, 40, 32, 32)
            textSize = 18f
            text = "PROHOR Sync sends only the measurements you select and allow in Health Connect to your linked PROHOR account over HTTPS. It includes the date and source when available. You can turn on background sync separately. Disconnect or remove saved phone measurements in Jibonrekha.\n\nপ্রহর সিঙ্ক হেলথ কানেক্টে বেছে নেওয়া ও অনুমতি দেওয়া মাপ তারিখ ও উৎসসহ আপনার সংযুক্ত প্রহর অ্যাকাউন্টে পাঠায়। স্বয়ংক্রিয় সিঙ্ক আলাদাভাবে চালু করতে পারেন। জীবনরেখা থেকে সংযোগ বন্ধ বা ফোনের সংরক্ষিত মাপ মুছতে পারেন।"
        })
    }
}
