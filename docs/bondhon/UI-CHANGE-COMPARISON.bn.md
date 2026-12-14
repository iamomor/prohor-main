# PROHOR — UI পরিবর্তনের নির্দিষ্ট তুলনা

আগের baseline: `e33f671` (`omor/shusthota-ai`); `main`-এর `66a637e`-র source tree একই। বর্তমানের প্রকৃত live screenshot নেওয়া হয়েছে। **আগের লেখা source-verified; পুরোনো screenshot নয়।** লোকাল preview-তে timeout হওয়ায় পূর্ণ before/after screenshot pair পাওয়া যায়নি।

[ছবিতে লাল ফ্রেমসহ তুলনা খুলুন](ui-comparison/index.html)

## ১ · বার্তা: ইতিহাসের নতুন প্যানেল

- **URL:** [/app/ask](https://prohor-main.vercel.app/app/ask)
- **কোথায়:** Communication tools-এর নিচে, Night companion / মূল chat-এর ওপরে।
- **আগে:** Communication tools-এর পরে সরাসরি মূল chat অংশ ছিল। ইতিহাস রাখার checkbox, saved-conversation selector বা history retry ছিল না।
- **এখন:** Chat-এর ওপরে Save my next questions… checkbox এবং Saved conversations selector যোগ হয়েছে। ইতিহাস আনা ব্যর্থ হলে Retry history আসে।
- **কার ক্ষেত্রে:** সাইন-ইন করা account prop থাকলে; সাধারণ নতুন ব্যবহারকারীও দেখতে পারেন।
- **বর্তমান কোড:** [BartaChatStarter.tsx](G:/prohor-main/src/features/barta/BartaChatStarter.tsx:411) · [আগের ফাইল](https://github.com/iamomor/prohor-main/blob/e33f67178e8ae4c03ea1a21d4c88b92652e682d0/src/features/barta/BartaChatStarter.tsx)

![১ · বার্তা: ইতিহাসের নতুন প্যানেল — বর্তমান প্রকৃত screenshot](ui-comparison/current-barta.jpg)

## ২ · বুঝি: আগে থেকে রাখা নমুনা খোলার বাটন

- **URL:** [/app/bujhi#report-review](https://prohor-main.vercel.app/app/bujhi#report-review)
- **কোথায়:** What can be saved now-এর ঠিক নিচে, ছবি আপলোড অংশের ওপরে।
- **আগে:** তিন ধাপের নির্দেশনার পরে সাধারণ ছবি দেওয়ার ফর্ম ছিল। নিজের stored sample খোলার আলাদা বাটন ছিল না।
- **এখন:** Review my saved fictional sample বাটন যোগ হয়েছে। ব্যর্থ হলে error text আসে। Manual review-এর সতর্কতার লেখাও বদলেছে: আগে ছবি থেকে পড়া যায়নি বলা হতো; এখন হাতে দেওয়া মান ছবির সঙ্গে মেলাতে বলে।
- **কার ক্ষেত্রে:** নিজের account-এ bujhi sample draft থাকলে বাটনটি আসে; সাধারণ upload ফর্ম বহাল।
- **বর্তমান কোড:** [AccountReportReview.tsx](G:/prohor-main/src/features/bujhi/AccountReportReview.tsx:303) · [আগের ফাইল](https://github.com/iamomor/prohor-main/blob/e33f67178e8ae4c03ea1a21d4c88b92652e682d0/src/features/bujhi/AccountReportReview.tsx)

![২ · বুঝি: আগে থেকে রাখা নমুনা খোলার বাটন — বর্তমান প্রকৃত screenshot](ui-comparison/current-bujhi.jpg)

## ৩ · পথ: আগের ভিজিট ও account-save লেখা

- **URL:** [/app/poth?tab=plan](https://prohor-main.vercel.app/app/poth?tab=plan)
- **কোথায়:** Prepare your visit শিরোনামের নিচে, ছয়টি প্রস্তুতির section index-এর আগে।
- **আগে:** শিরোনামের নিচে ছয়টি অংশ ও browser-local সংরক্ষণের ব্যাখ্যা ছিল। জীবনরেখার শেষ ভিজিটের প্যানেল ছিল না।
- **এখন:** Your saved visit plan belongs to your signed-in account / Saved to your account লেখা আছে। Last visit saved in Jibonrekha নামে নতুন প্যানেল, তারিখ ও Open Jibonrekha লিংক এসেছে।
- **কার ক্ষেত্রে:** Account plan হলে account-save লেখা; জীবনরেখায় আগের মাতৃ visit থাকলে visit panel।
- **বর্তমান কোড:** [PothPlan.tsx](G:/prohor-main/src/features/poth/PothPlan.tsx:110) · [আগের ফাইল](https://github.com/iamomor/prohor-main/blob/e33f67178e8ae4c03ea1a21d4c88b92652e682d0/src/features/poth/PothPlan.tsx)

![৩ · পথ: আগের ভিজিট ও account-save লেখা — বর্তমান প্রকৃত screenshot](ui-comparison/current-poth.jpg)

## ৪ · পথ: একই চেকবক্স, সেভের লেখা ও কাজ বদলেছে

- **URL:** [/app/poth?tab=plan#poth-visit-preparation](https://prohor-main.vercel.app/app/poth?tab=plan#poth-visit-preparation)
- **কোথায়:** What to bring-এর progress bar-এর নিচে; ডান পাশের At a glance card-এও save label।
- **আগে:** বাটনে Save in this tab; summary-তে Save on this device। এই browser/tab-এ রাখা হতো।
- **এখন:** বাটন ও status-এ Save to my account / Saved to your account। আট চেকবক্স plan-এর সঙ্গে account-এ সেভ হয়। What is saved? লেখাও বদলেছে। চেকবক্সের আট প্রশ্ন ও মূল বিন্যাস নতুন নয়।
- **কার ক্ষেত্রে:** সাইন-ইন করা account plan। Public/browser-only পথে পুরোনো local সংরক্ষণ বহাল।
- **বর্তমান কোড:** [PothVisitPreparation.tsx](G:/prohor-main/src/features/poth/PothVisitPreparation.tsx:106) · [আগের ফাইল](https://github.com/iamomor/prohor-main/blob/e33f67178e8ae4c03ea1a21d4c88b92652e682d0/src/features/poth/PothVisitPreparation.tsx)

![৪ · পথ: একই চেকবক্স, সেভের লেখা ও কাজ বদলেছে — বর্তমান প্রকৃত screenshot](ui-comparison/current-poth-checklist.jpg)

## ৫ · অ্যাকাউন্ট / সেবাদাতা / সহায়ক: ডেমো প্যানেল

- **URL:** [/app/account](https://prohor-main.vercel.app/app/account)
- **কোথায়:** পেজের একেবারে ওপরে, আগের profile/workspace-এর আগে।
- **আগে:** মায়ের অ্যাকাউন্টে সরাসরি My account profile card আসত। সেবাদাতা ও সহায়কের পেজেও এই showcase panel ছিল না।
- **এখন:** ওপরে Synthetic showcase account প্যানেল। মায়ের জন্য Load my module sample data লিংক; অন্য demo role-এ Prepare my sample account ও authorized work লিংক। My Barta history ও My Poth preparation-ও যোগ হয়েছে।
- **কার ক্ষেত্রে:** শুধু server allowlist-এ থাকা demo account। একই component /provider এবং /supporter-তেও বসেছে। ছবিটি মা-অ্যাকাউন্টের সংস্করণ।
- **বর্তমান কোড:** [RoleDemoData.tsx](G:/prohor-main/src/features/shusthota/demo/RoleDemoData.tsx:20) · [আগের ফাইল](https://github.com/iamomor/prohor-main/blob/e33f67178e8ae4c03ea1a21d4c88b92652e682d0/src/features/shusthota/demo/RoleDemoData.tsx)

![৫ · অ্যাকাউন্ট / সেবাদাতা / সহায়ক: ডেমো প্যানেল — বর্তমান প্রকৃত screenshot](ui-comparison/current-account.jpg)

## ৬ · সুস্থতা: ডেমো বারের উপস্থিতি ও ব্যাখ্যা

- **URL:** [/app/shusthota#demo-data](https://prohor-main.vercel.app/app/shusthota#demo-data)
- **কোথায়:** সুস্থতার শুরুর অংশে, Today/check-in-এর ওপরে; #demo-data-তে গেলে সরাসরি দেখা যায়।
- **আগে:** নির্দিষ্ট পুরোনো দুই test email-এ ছোট Load sample records… বার দেখাত। omor@gmail.com সেই পুরোনো email তালিকায় ছিল না।
- **এখন:** Configured showcase account-এও বার আসে। এখন fictional records/module drafts ও demo provider-এ ২৯ দিনের sample message/reply permission-এর ব্যাখ্যা আছে। মূল mood/water/habit cards-এর ডিজাইন এই পরিবর্তনে বদলানো হয়নি।
- **কার ক্ষেত্রে:** নির্দিষ্ট demo/showcase account। নতুন সাধারণ ব্যবহারকারীর জন্য স্বয়ংক্রিয় demo bar নয়।
- **বর্তমান কোড:** [DemoDataBar.tsx](G:/prohor-main/src/features/shusthota/demo/DemoDataBar.tsx:41) · [আগের ফাইল](https://github.com/iamomor/prohor-main/blob/e33f67178e8ae4c03ea1a21d4c88b92652e682d0/src/features/shusthota/demo/DemoDataBar.tsx)

![৬ · সুস্থতা: ডেমো বারের উপস্থিতি ও ব্যাখ্যা — বর্তমান প্রকৃত screenshot](ui-comparison/current-shusthota.jpg)

## ৭ · নতুন route

`/account/barta` ও `/account/poth` baseline-এ ছিল না; এখন বিদ্যমান component দিয়ে নিজের account-এর history/plan খোলে। আলাদা screenshot নেওয়া হয়নি। মূল source: `src/app/account/barta/page.tsx` ও `src/app/account/poth/page.tsx`।

## ৮ · data-only পরিবর্তন

বার্তার prefilled প্রশ্ন, সংকেতের `/app/care/new` message draft ও পথের ভরা plan values নিজের database থেকে আসে। এগুলোকে নতুন layout/control বলা হয়নি। মূল Bondhon UI, CSS/tokens, shared UI primitives ও layout files-এ এই কাজের diff নেই।

## যাচাই ও সীমা

- বর্তমান ২০টি changed/new TSX file-এর ১৯টির hash সর্বশেষ published release copy-এর সঙ্গে হুবহু মিলেছে; `PothVisitPreparation.tsx`-এ শুধু শেষের whitespace পার্থক্য, text সমান। তাই ছবির দৃশ্যমান কোড বর্তমান local source-কে প্রতিনিধিত্ব করে; এগুলো সরাসরি local render-এর screenshot নয়।
- নতুন screen-এর ছবি হিসেবে পুরোনো source-এর অনুকরণ বা image-generated কোনো ছবি ব্যবহার হয়নি।
- screenshot নেওয়ার সময় কোনো data Save/Send, consent, report review বা demo loader চালানো হয়নি। শুধু navigation ও পড়া হয়েছে।
- desktop 1920×1080; mobile/সব role-এর পৃথক দৃশ্য ধরা হয়নি। Demo panel-এর ছবিটি মূল মা-অ্যাকাউন্টের; provider/supporter-এ একই component-এর role-specific button থাকে।

