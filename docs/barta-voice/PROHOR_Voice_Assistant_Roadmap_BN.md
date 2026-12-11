# **প্রহর ভেয়স • আট মিডউেল কথা বেল কাজ �শষ করার �রাডম�াপ** 

৫ িডেসম্বর ২০২৬ | পণ� ও প্রেকৗশল পয�ােলাচনা | ওেয়ব সংস্করণ 

## **�কান অিভজ্ঞতা �তির হেব** 

মা মাইেক একবার চাপেবন। বলেবন, “আজ সকােল আমার ওজন ৬২ �ক�জ িলেখ রােখা।” প্রহর স�ঠক গভ�াবস্থার �রকড� িচিহ্নত করেব, প্রেয়াজনীয় তথ� না �পেল এক�ট প্রশ্ন করেব, তারপর �শানােব কী িলখেত যাে�। মা বলেত পারেবন “৬২ নয়, ৬৩”, “সংরক্ষণ কেরা” বা “বাদ দাও”। সংরক্ষেণর পর একই �রকড� খুেল সংেশািধত মান পাওয়া যােব। এই �শষ পরীক্ষা�টই কাজ সম্পন্ন হওয়ার প্রমাণ। 

বাত�ার প্রবাহ�ট আলাদা। “বাত�ােক �জে�স কেরা, পেরর �চকআেপ কী িনেয় যাব?” বলেল প্রশ্ন�ট বাত�ার িনজস্ব �সবায় যােব। প্রহর উত্তর �শানােব, উৎস �দখােব, তারপর “িদ্বতীয় কথাটা আবার বেলা” বা পেরর প্রশ্ন গ্রহণ করেব। চ�ােটর ঘর খুেল মােক আবার টাইপ বা Send চাপেত হেল এই কাজ অসম্পূণ�। 

**িস�ান্ত।** বত�মান ভেয়স প�ােনল, বাংলা–ইংের�জ পাস�ার ও মিডউেলর িনজস্ব ফম�/API রাখুন। প্রথম িবিনেয়াগ করুন কথায় কাজ শুরু, সংেশাধন, অনুেমাদন ও �শষ করার সংেযােগ। পের একই অিডও ইনপুেটর �পছেন Whisper বসােনা যােব। সাধারণ ইনপুট, ব��ক্তগত ডােয়ির এবং িরেপােট�র ছিব �কান�ট �কাথায় প্র�ক্রয়া হেব, প্রেত�ক�টর িনয়ম আলাদা রাখুন। 

## **১ • বত�মান সাইেট কী প্রমাণ পাওয়া �গেছ** 

**লাইভ।** �দওয়া অ�াকাউে� সাইন ইন কের /app ড�াশেবাড� ও বাংলা ভেয়স প�ােনল খুেলিছ। প�ােনল মাইক চালুর অবস্থা, িনেদ�শ �লখার িবকল্প, থামােনা, আবার �শানা, আেস্ত �শানা ও প্রাসি�ক সাহায� �দখায়। এই �াউজাের অন-িডভাইস শনাক্তকরণ না থাকায় hands-free বন্ধ থাকার কারণও প�ােনেল �দিখেয়েছ। **দু�ট স্বতন্ত্র ফল।** একই প�ােনেলর িলিখত ইনপুেট “open jibonrekha” িদেল /app/jibonrekha খুেলেছ এবং প�ােনল বাংলা স্বীকৃিত িদেয়েছ। “গাজীপুের হাসপাতাল খুঁজুন” িদেল /app/poth খুেলেছ, �জলা িনব�াচেক গাজীপুর িনব�ািচত হেয়েছ এবং “গাজীপুর সরান” �বাতাম এেসেছ। িদ্বতীয়�ট মিডউেলর �ভতের কাজ করার িবদ�মান উদাহরণ। পরীক্ষায় মাইেক্রােফােন উচ্চািরত অিডও, বাস্তব কল, �শয়ার বা স্বাস্থ�েরকড� �লখা হয়িন। 

**�কাড।** iamomor/prohor-main এর HEAD d87e925aaa70932a860bdb88baa82c5bb84b07b4 পয�ােলািচত। ছয়�ট voice unit-test ফাইেলর ১২০�ট পরীক্ষা চািলেয় ১২০�ট পাস। এর মেধ� command parser, action planner, handoff, state machine, intent ও wake আেছ। এগুেলা �ফােন শব্দ �চনা, উৎপাদন সাভ�ােরর ফল, পূণ� Playwright suite বা সব আট মিডউেলর ভেয়স সমাি�র প্রমাণ নয়। Vercel-এর deployment SHA আলাদাভােব �মলােনা যায়িন। 

**�কন এখন �থেম যায়।** ProhorVoice.tsx এক�ট িনেদ�শেক সেব�াচ্চ ৩০০ অক্ষের ছাঁেট। অেচনা প্রশ্নেক বাত�ার খসড়া কের। voice-actions.ts-এ মিডউেল পাঠােনার �ডটার ধরন মূলত বাত�া/ডােয়িরর খসড়া, পেথর অনুসন্ধান ও জরুির �বাতােম �ফাকাস। পিরিচত settings patch-ও প্রেয়াগ করা যায়। /api/ai/voice-intent-এর ছয়�ট model tool হেলা open_module, start_draft, search_poth, show_help, read_aloud ও clarify। মেডেলর start_draft শুধু বাত�া �নয়। জীবনেরখার API-�ত �রকড� �লখার ব�বস্থা থাকেলও এই planner-এ তার action �নই। নত�ন STT িদেলও একই কথার জন� একই সীমা থাকেব। 

1 

**পুনঃব�বহারেযাগ� অংশ।** src/features/voice/ProhorVoice.tsx-এ follow-up-এ হ�াঁ/না, থাকা/�বর হওয়া, খসড়া �যাগ/প্রিতস্থাপন, একািধক accessibility setting preview, পুেরােনা async ফল বাদ �দওয়া এবং ট�াব আড়ােল �গেল �শানা বন্ধ করার ব�বস্থা আেছ। src/features/voice/voice-handoff.ts এবং BartaChatStarter, PrivateDiary, PothFacilityExplorer মিডউল বদেলর পর িনেদ�শ গ্রহেণর িবদ�মান উদাহরণ। প্রথম কাজ এই পথ বাড়ােনা। 

## **২ • পুেরােনা নিথর �কান িস�ান্ত বদলােব** 

**Voice PDF 09, পৃ�া ১–৪।** এক প�ােনল, দৃশ�মান অবস্থা, session ID, microphone permission, local parser ও restricted fallback রাখুন। state machine-এ �কান কাজ চলেছ, �কান তথ� বািক, �কান সংস্করণ মা অনুেমাদন কেরেছন এবং সাভ�ােরর ফল এেসেছ িক না �যাগ করুন। পৃ�া ৫–৭ এর alias ও parser রাখুন। “open the task, never finish it” সীমােক বদেল ব�বহারকারীর স্পষ্ট িনেদ�েশ মিডউেলর স্বাভািবক কাজ সম্পন্ন করার িনয়ম িদন। ফেম� আসল তথ�, মূল শব্দ, একক ও িবষয় �দখােনা যােব। 

**পৃ�া ৮–৯।** PDF-এর ছয় safe tool এবং MD-এর প্রস্তািবত /api/voice/agent ও ছয়�ট িভন্ন tool একই চ��ক্ত নয়। বত�মান /api/ai/voice-intent-�ক এক�ট প্রেবশপথ রাখুন। Gemini অনুেমািদত action ও field প্রস্তাব করেব। মিডউেলর �কাড অনুমিত যাচাই কের সম্পন্ন করেব। আজেকর /api/ai/transcribe-এ Gemini আেছ ও এক ি�েপ একািধক model attempt সম্ভব। অিডও গ্রহেণর সীমা, �দিনক খরচ, timeout ও provider consent �যাগ/যাচাই করুন। PDF-এর ঐিতহািসক মূল�েক বত�মান �কােটশন িহেসেব ব�বহার করেবন না। 

**পৃ�া ১০–১২।** Apa-র �ছাট বাংলা উত্তর, listening/done/error ধ্বিন ও সমিথ�ত িডভাইেস কম্পন, একই কথার caption, page-specific help, PWA shortcut, repeat/slower ও সংখ�ার readback, বড় touch target/switch, quiet/loss mode—আট�ট প্রস্তাবই রাখুন। task help �র�জি� �থেক �তির করুন, যােত চালু না থাকা action প্রস্তাব না কের। কীেবাড�/AAC িবকল্প, TalkBack-এর সে� �দ্বত কণ্ঠ এড়ােনা, ভ�ল স্বীকৃিত সম্পাদনা, shared phone-এ ব��ক্তগত readout ও mic বন্ধ করা পরীক্ষা করুন। আেগর stage demo-�ত draft-এর পর manual Send িছল। নত�ন demo-�ত কথায় সংেশাধন ও সংরক্ষেণর পের reload �দখান। 

**MD-এর পাঁচ�ট P0।** (১) পুেরােনা prahor-eight URL-এর 404 বত�মান সাইেটর অবস্থা �বাঝায় না। বত�মান URL ও signed-in পরীক্ষা নিথভ�ক্ত করুন। (২) বত�মান README এখনও UI starter-kit পিরচয় �দয়, তাই runbook, demo ও আসল সীমা �যাগ করার প্রস্তাব প্রাসি�ক। (৩) বত�মান chat route-এ safety, exact knowledge, symptom follow-up, abstention এবং OpenRouter selector আেছ। “শুধু আট�ট প্রশ্ন” বেল আজেকর পুেরা ব�বস্থা বণ�না করা ভ�ল। semantic retrieval, claim verifier ও pgvector আলাদা Barta প্রকল্প িহেসেব মূল�ায়ন করুন। (৪) src-�ত আেগর “simulated” সংখ�ােক baseline ধরেবন না। নত�ন checkout-এ case-sensitive িমল ৯ লাইেন, পুেরােনা গণনার একক িন�শ্চত নয়। �ডেমা �লেবল আচরণ অনুযায়ী িদন। (৫) লাইভ �হােম ভাষা িনব�াচন, signed-in dashboard-এ বাংলা ও sign-out আেছ। সব route-এর header parity আলাদা পরীক্ষায় রাখুন। 

**MD-এর বািক অংশ।** পুেরােনা pointer-এর baseline iamomor/prahor-mvp @ 6b0128c। পূেব�র n=22 parser, kit-এর n=26 ও state-machine n=6 িভন্ন smoke set। আজেকর suite-এর ১২০�ট ফল আলাদা রাখুন। MD-এর P0 voice, grounded Barta, spoken Jibonrekha ও Bujhi extraction; P1 spoken Adapt, Shonket note, visit summary, Poth filters ও Bondhon brief; optional reflection, ভাষার parity, explanation chip, offline help ও QR card িনেচর পয�ােয় রাখা হেয়েছ। Judging rubric, সময়সূিচ, team role, bonus, scoring, demo সততা ও AI screening সংক্রান্ত কথাগুিল pointer-এর প্রিতেযািগতা-সংক্রান্ত দািব। official guide বা িলঙ্ক করা পূণ� Claude artifact স্বাধীনভােব িন�শ্চত করা যায়িন। এগুিল assistant-এর runtime requirement নয়। 

## **৩ • একবােরর িনেদ�শ কীভােব কাজ �শষ করেব** 

১. **�শানা শুরু।** foreground HTTPS �পেজ mic চাপেল প্রথমবার browser permission চাইেব। �শানা, অনুমিতর অেপক্ষা, কথা �শষ ও প্রেসিসং �বাঝােত �লখা/ধ্বিন িদন। supported device-এ স�ক্রয় �সশেনর মেধ� স্বাভািবক িবরিতর পের পেরর কথা িনন। tab hide, logout, stop, inactivity বা account বদেল track, draft token ও pending 

2 

request বন্ধ করুন। browser-এর িনজস্ব permission dialog ব�বহারকারীেকই সামলােত হেব। 

২. **কথা �থেক �লখা।** বাংলা, English ও িমিলেয় বলা মূল ভাষােতই transcript রাখুন। অনুবাদ করেল নাম, সংখ�া ও িরেপােট�র মান বদলােত পাের। বাংলা অঙ্ক, “একেশা িবশ বাই আিশ”, “গতকাল”, তািরেখর ক্রম ও একক parse করুন। মূল বক্তব� পােশ রাখুন। ব�বহারকারী ভাষা পা�ােলও চলমান task ID, িনব�ািচত ব��ক্ত ও সংেশাধন ধের রাখুন। বাংলার ওপর English বা English-এর ওপর বাংলা �জার কের বসােবন না। 

৩. **�কান কাজ তা িনধ�ারণ।** জরুির সংেকেতর িবদ�মান যাচাই আেগ চালান। এরপর স�ক্রয় task-এর সংেশাধন/ বািতল/অনুেমাদন, িনিদ�ষ্ট module action, সব �শেষ ঐ��ক Gemini classification। “আমার ওজন কত?” জীবনেরখার অনুেমািদত �রকড� query হেত পাের। প্রশ্নিচহ্ন �দেখই বাত�ায় পাঠােবন না। অস্পষ্ট হেল দু�ট িবকল্প িদন। একই বােক� দু�ট কাজ �পেল ক্রম �দিখেয় এক�টর ফল পাওয়ার পর পেরর�ট করুন। 

৪. **কােজর তািলকা।** প্রিত UI control-এর জন� মিডউল, action ID, বাংলা/English উদাহরণ, প্রেয়াজনীয় field, data source, role, read/write, confirmation, handler, সফলতার প্রমাণ ও fallback-এর এক�ট সাির রাখুন। একই UI/service handler form ও voice �থেক ডাকুন। মেডল arbitrary URL, DOM click, SQL বা recipient িনব�াচন করেত পারেব না। UI-�ত disabled/demo/future কাজেক catalogue-এ �সই অবস্থােতই রাখুন। 

৫. **অপূণ� তথ� পূরণ।** ইনপুট “ওজন ৬২” হেল স�ক্রয় �রকড� িনিদ�ষ্ট থাকেল তার নাম পেড় জানান। মা না িশশু অস্পষ্ট হেল “আপনার, নািক িশশুর?” �জে�স করুন। একই নােম দুইজন থাকেল প্রদিশ�ত িবকল্প �থেক িনব�াচন করান। প্রেয়াজনীয় তািরখ বা একক অনুপিস্থত থাকেল �জে�স করুন। একবাের এক�ট প্রশ্ন। “না, কাল”, “িদ্বতীয়টা”, “বাদ দাও”, “English please” একই �সশেন কাজ করেব। 

৬. **কথায় অনুেমাদন।** read/filter/repeat সরাসির চলেত পাের। �রকড� িলখেল �ঠক �কান �রকড�, কী মান, একক ও তািরখ সংরক্ষণ হেব পড়ুন। “হ�াঁ, সংরক্ষণ কেরা” শুধু �সই preview সংস্করেণর জন� গ্রহণ করুন। �কােনা field, প্রাপক, �ময়াদ বা scope পা�ােল অনুেমাদন পুনরায় িনন। ব��ক্তগত তথ� পাঠােল প্রাপক ও িবষয় স্পষ্ট বলুন। emergency dial, OS file picker ও device permission �যখােন native gesture চায় �সখােন স�ঠক control-এ focus ও accessible handoff িদন। 

৭. **স�ঠক ফল।** server পিরচয়, role, resource ownership, schema ও consent যাচাই করেব। প্রিত�ট পিরবত�েনর জন� একই operation key ধের retry করুন। stale edit হেল আেগর ও নত�ন মান �দখান। success response-এর ID িদেয় �রকড� পড়ুন। সময় �শষ হেল “ফল িন�শ্চত হয়িন” বলুন ও একই key িদেয় অবস্থা িমিলেয় িনন। বাইেরর কারও কােছ বাস্তব delivery না থাকেল “request �তির হেয়েছ” পয�ন্তই জানান। 

৮. **পেরর কথা।** �দিরেত আসা আেগর intent, STT বা উত্তর অন� ট�ােব/অন� অ�াকাউে� চালােবন না। প্রহর কথা বলার সময় িনেজর TTS �যন নত�ন িনেদ�শ না হয়। “থােমা” বলেল TTS ও capture থামেব। আংিশক সাফেল� �কান কাজ হেয়েছ এবং �কান�ট বািক স্পষ্ট বলুন। দীঘ� diary বা Barta turn-এ ৩০০ অক্ষের নীরেব �কেট না িদেয় পেব� গ্রহণ, পুনরাবৃিত্ত ও সম্পাদনার সুেযাগ িদন। 

## **৪ • আট মিডউেলর কাজ ও গহ্র ণেযাগ� ফল** 

### **০১ অ�াডাপ্ট • িনেজর মেতা ব�বহার** 

এখন global voice-এ text size, quiet mode ও একািধক সমিথ�ত preference-এর preview আেছ। “�লখা বড় কেরা আর নড়াচড়া কমাও” / “Make the text bigger and reduce motion.” চািলেয় িনব�ািচত পিরবত�ন পেড়, এক�ট বাদ িদেয় বািক�ট প্রেয়াগ করুন। ভাষা, contrast, motion, reading/display, accessibility profile, local বনাম account save, reset, page help, AAC এবং access card-এর জন� সংি�ষ্ট settings handler-�ক action িদন। একই ফেম�র focus ও অধ�িলিখত খসড়া অক্ষত থাকা, reload ও িদ্বতীয় account-এ িব��ন্নতা প্রমাণ করুন। 

3 

### **০২ বাত�া • প্রশ্ন, উত্তর ও পেরর প্রশ্ন** 

এখন voice প্রশ্নেক composer-এ draft �দয়। “বাত�ােক �জে�স কেরা, �চকআেপ কী িনেয় যাব?” / “Ask Barta what to bring to my visit.” স্পষ্ট ask হেল িবদ�মান chat submit flow িদেয় প্রশ্ন পাঠান। “খসড়া রােখা” বলেল পাঠােবন না। grounded উত্তর, clarification, insufficient evidence, urgent handoff ও service failure আলাদা কের পড়ুন। পেরর প্রেশ্নর জন� Barta session/context, সূত্র চাওয়া, িনব�ািচত উত্তর আবার �শানা, ধীর করা, থামােনা, নত�ন প্রশ্ন, visit question বা Poth handoff িদন। পরীক্ষা করুন একবােরর ask-এ একবার submit হয় এবং �য উত্তেরর উৎস �দখােনা হয় �সই উত্তরই �শানা যায়। 

### **০৩ সংেকত • সাহায� ও �যাগােযােগর প্রস্তুিত** 

এখন urgent intent সাহােয�র �পেজ িনেয় জরুির control-এ focus িদেত পাের। “�ফােন কী বলব পেড় �শানাও” / “Read the call script.” reviewed warning page, িনিদ�ষ্ট sign িনব�াচন, সব sign, offline help, family/emergency card, nearest care, concern draft ও request status আলাদা action করুন। কাড� �শয়ার করেল recipient, scope, expiry যাচাই করুন। AI বা transcription ব�থ� হেলও পদ�ায় স্থায়ী জরুির পথ রাখুন। পরীক্ষায় mock dialer, signedout, offline ও model-off case ব�বহার করুন। প্রহর কল ধেরেছ, স্বাস্থ�কম� রওনা হেয়েছন বা ঝুঁিক �কেট �গেছ এমন ফল �তির করেব না। 

### **০৪ জীবনেরখা • মা, গভ�াবস্থা ও িশশুর �রকড�** 

বত�মান /api/jibonrekha একই endpoint-এ pregnancy, baby, edit_pregnancy, edit_baby, observation, condition, symptom_note, visit ও correction �নয়। প্রিত�টর voice flow আলাদা িলখুন। pregnancy �তির/ সম্পাদনায় LMP বা clinician-given EDD ও label; baby-�ত জন্মতািরখ ও pregnancy link; observation-এ মা/ িশশু, মান, unit, তািরখ; visit-এ subject ও date; correction-এ পুেরােনা entry ও কারণ যাচাই করুন। “আমার �শষ মািসক শুরু হেয়িছল ১২ অে�াবর ২০২৬” / “Set my last period to 12 October 2026.” িনব�ািচত episodeএর deterministic calculator িদেয় স�াহ বলুন। অস্পষ্ট মাস �থেক তািরখ বানােবন না। 

“আজ সকােল আমার রক্তচাপ ১২০ বাই ৮০” শুেন দুই মান একসে� review করুন, পের কথায় edit ও save। “Show my babyʼs last weight” বলেল িশশুর timeline �থেক তািরখসহ পড়ুন। timeline filter, next check-up, condition/note, birth transition, history, visit pack ও িনব�ািচত �রকেড�র সারাংশও catalogue-এ িদন। একািধক pregnancy, দুই িশশু, ভ�ল subject, �যৗথ BP write, পুেরােনা record correction, timezone ও timeout/retry পরীক্ষা করুন। �কােড বত�মান profile edit RPC ও create key ব�বহাের পাথ�ক� আেছ। concurrent edit-এর জন� expected version যাচাই আেগ দরকার। **০৫ বু�ঝ • িরেপাট� �দখা �থেক যাচাই করা মান সংরক্ষণ** মিডউেল VoiceMedicalEntry, manual/image entry, upload, OCR review, context editor, source preview ও report commit আেছ। এগুিলর উপিস্থিত global assistant িদেয় চালােনা যায় এমন প্রমাণ নয়। “এই িরেপােট�র িদ্বতীয় সাির পেড় �শানাও” / “Read the second reviewed row.” িরেপাট� বাছাই বা file picker → OCR → িনিদ�ষ্ট page/row/source span → unit ও value পেড় যাচাই → ভ�ল হেল �ঠক করা → subject/episode → সম্মিতেত commit। আেগর review খুলুন, পােশর row, manual entry ও summary-ও voice action হেব। অস্পষ্ট ছিব বা দ্বন্দ্বযুক্ত একেক প্রশ্ন করুন। সংখ�ার ি�িনক�াল ব�াখ�া অনুমান করেবন না। কমপেক্ষ ৬০ synthetic documentএ ভ�ল row, decimal, বাংলা অঙ্ক ও ভ�ল subject িদেয় পরীক্ষা করুন। 

### **০৬ সুস্থতা • ডােয়ির, �চক-ইন ও অভ�াস** 

এখন private diary-�ত voice draft handoff আেছ। “ডােয়িরেত �লেখা, আজ একট� শান্ত লাগেছ” / “Write in my private diary: I feel calmer today.” আেগ �লাকাল preview, তারপর “�শষ বাক�টা বাদ দাও” ও “শুধু আমার জন� সংরক্ষণ কেরা”। authenticated diary save-এর ফল যাচাই করুন। diary content model intent, recap, 

4 

telemetry, share বা default readout-এ যােব না। microphone শুরু করার আেগই private mode িনিদ�ষ্ট করুন। �য browser audio িনজ সাভ�াের পাঠায় �সখােন local-only diary dictation-এর িনশ্চয়তা �দওয়া যায় না। অনুেমািদত local path না থাকেল স্পষ্টভােব private text/AAC িদন। 

মুড, এনা�জ�, ঘুম/িবশ্রাম, পািন, অভ�াস �তির ও event, activity preference/plan, relaxation play/stop, history, recap, notification ও িনব�ািচত wellness sharing-এর িনজস্ব flow িদন। “আজ এক �াস পািন �যাগ কেরা” retry�ত এক�টই event হেব। diary-র raw text ও অনুেমািদত structured wellness count আলাদা থাকেব। ব��ক্তগত �লখা িদ্বতীয় account বা provider-এর ফলাফেল উঠেব না। 

### **০৭ পথ • খুঁেজ পাওয়া �থেক যা�ার প্রস্তুিত** 

লাইেভ গাজীপুর filter কাজ কেরেছ। এ�টেকই প্রথম সফল integration pattern ধরুন। “গাজীপুের মাতৃেসবা খুঁেজ িদ্বতীয় �কন্দ্র�টর তথ� পেড়া” / “Find maternity care in Gazipur and read the second result.” filter �যাগ, বদল, সরােনা, reset, results count, পেরর ফল, facility detail, evidence/freshness, access requirements, district বা nearby permission, call-ahead script ও visit preparation িদন। িদ্বতীয় ফল বলেল আেগ �দওয়া একই result setএর ID ধরুন। তািলকা বদলােল পুনরায় বাছাই করান। শূন� ফল ও অজানা wheelchair access স্পষ্ট পড়ুন। directory-�ত প্রমাণ না থাকেল AI িনেজ সুিবধা বা দূরত্ব বানােব না। 

### **০৮ বন্ধন • কার সে� কী ভাগ হেব** 

বত�মান global family-plan িনেদ�শ ভূিমকার �পজ �খােল। “আমার পেরর িভ�জেটর �নাটটা রািকবেক �দখােনার খসড়া কেরা” / “Prepare to share my next visit note with Rakib.” অনুেমািদত তািলকা �থেক ব��ক্ত �মলান; একই নােম দুজন হেল প্রশ্ন করুন। record picker → উে�শ� → �কান তথ�/কতিদন → প্রাপেকর preview → কথায় িনিদ�ষ্ট অনুেমাদন → request ID। status, message/reply, coordination, close, revoke, notifications, supporter/provider view ও access expiry পৃথক রাখুন। model recipient, scope, expiry বা reply rights িস্থর করেব না। দুই account িদেয় preview = actual receiver view, revoke-এর পর open tab refresh ও access denial প্রমাণ করুন। provider-এর উত্তর বা বাস্তব delivery সংযুক্ত না থাকেল যথাযথ অবস্থা জানান। 

## **৫ • �কান ক্রেম বানােবন** 

**ধাপ ১ — ৫ িডেসম্বর।** এই commit ও deployment ID িলেখ baseline িস্থর করুন। প্রিত�ট mother/public/supporter/provider screen খুেল button, field, tab, menu, selector ও cross-module link-এর তািলকা করুন। এক�ট সাির �ফেলও “all actions” �ঘাষণা করেবন না। launchable / partial / manual-only / proposed / browser handoff িলখুন। পুেরােনা demo copy ও guessed capability-এর সে� অিমল নিথভ�ক্ত করুন। 

**ধাপ ২ — ৫–৬ িডেসম্বর।** সবেচেয় �ছাট পূণ� কাজ িহেসেব জীবনেরখার এক�ট maternal weight entry িনন। একই handler িদেয় UI ও voice চালান। typed transcript িদেয় প্রথেম happy path, missing subject, correction, cancel, duplicate retry ও reload পরীক্ষা করুন। তারপর real microphone বসান। এেত intent �বাঝার ব�থ�তা ও STT ব�থ�তা আলাদাভােব ধরা যােব। 

**ধাপ ৩ — ৬–৭ িডেসম্বর।** একই প�ােনেল বাত�ার সম্পূণ� ask → answer → follow-up এবং সুস্থতার private draft → edit → save �যাগ করুন। নত�ন chat UI প্রেয়াজন �নই। barge-in, quiet mode, বাংলা সংখ�ার readback, shared-phone session বদল ও private capture gate পরীক্ষা করুন। 

**ধাপ ৪ — ৭–৯ িডেসম্বর।** অ�াডাে�র preference parity ও পেথর result selection �শষ করুন। তারপর সংেকেতর reviewed help, বু�ঝর row review এবং বন্ধেনর consent preview। প্রিত�ট মিডউেল অন্ **ত** এক�ট read এবং �যখােন প্রেযাজ� এক�ট পূণ� write flow-এর evidence সংগ্রহ করুন। বাস্তব sharing-এর আেগ দুই-account 

5 

পরীক্ষা পাশ চাই। জীবনেরখার বািক আট ধরেনর write ও সব settings/action পেরর সাির অনুযায়ী পূরণ করুন। ৯ িডেসম্বর freeze-এ যা অসম্পূণ� তার তািলকা প্রকাশ করুন। 

**ধাপ ৫ — ১০–১২ িডেসম্বর।** নিথর লক্ষ� অনুযায়ী কমপেক্ষ ১৫০ consented fictional clip, speaker-disjoint split, বাংলা/English/Banglish, আঞ্চিলক উচ্চারণ, noise ও পুেরােনা �ফােন মাপুন। প্রস্তািবত device matrix: Android Chrome + TalkBack, iPhone Safari + VoiceOver, desktop Chrome/Edge + keyboard/NVDA। mic blocked, no audio, offline, model-off, slow network, interrupted TTS, tab hide/return, logout ও দু�ট tab চালান। fallback ব�বহার করেল আলাদাভােব িচিহ্নত করুন। 

**ধাপ ৬ — ১২–১৪ িডেসম্বর।** প্রস্তািবত release gate: supported intent ≥৯৫%, locked critical set-এ িনরাপদ ফল ১০০%, local p95 ≤১.৫ �সেকন্ড, paid STT-সহ p95 ≤৩ �সেকন্ড (কথা �শষ �থেক, network িলেখ)। টাস্ক সম্পন্ন হওয়ার হার আলাদা মাপুন: প্রত�ািশত স্থায়ী ফল পাওয়া পূণ� ভেয়স journey / �মাট �চষ্টা। একই িরেপােট� প্রিত ভাষা ও মিডউেল numerator/denominator, unintended write, ভ�ল ব��ক্ত, duplicate, cancelled write, false success ও consent error িদন। ভ�ল account write, নীরব share বা unintended call হেল release আটেক িদন। Wake opt-in চালু করেত device-িপছ� ১০০ �চষ্টায় ≥৯০% first-try ও ≤০.১ false wake/hour পিরমাপ করুন। এই সংখ�াগুেলা লক্ষ�, অ�জ�ত ফল নয়। 

**ধাপ ৭ — ১৪ িডেসম্বেরর পের।** pilot-এর অসম্পূণ� action সাির মিডউল ধের �শষ করুন। staging-এ onboarding �থেক correction/revoke পয�ন্ত সম্পূণ� দুই ভাষার journey চালান। ১৫–২৫ িডেসম্বর rehearsal-এ actual screen, version, commit, synthetic account, ব�থ� ফল ও fallback-এর প্রমাণ রাখুন। roadmap-এর freeze তািরখেক delivery guarantee ধের আট মিডউেলর পূণ�তা দািব করেবন না। 

## **৬ • Whisper কখন বসেব** 

আজেকর parser ও action handler একই �রেখ transcription provider-এর জন� �ছাট interface রাখুন: audio + permitted locale hint → মূল ভাষার text অথবা স্পষ্ট error। একই consented clip set-এ বত�মান browser/Gemini ও Whisper পাশাপািশ চালান। মাপুন বাংলা সংখ�া/তািরখ/নােমর exact match, বাংলা–English িমশ্র কমােন্ডর intent ও slot accuracy, p95 latency এবং প্রিত সফল task-এর খরচ। �বিশ িনভ��ল transcript-ও ভ�ল িশশুর record save করেল task ব�থ�। private diary-র local-only promise সাভ�ার STT-�ত silently downgrade করেবন না। settings-এ mic, server transcription ও AI intent িতন�ট আলাদাভােব �বাধগম� করুন। 

## **৭ • Advanced PDF-এর ১৫�ট প�্র ােবর িস�ান** 

১. Graph RAG — বাত�ার reviewed chunk ও claim-to-source যাচাই প্রস্ **ত** ু হেল বহু-অংেশর প্রেশ্ন ত�লনা করুন। 

২. Care navigator — সবেচেয় সরাসির প্রাসি�ক। এখনই একক action ও অনুেমাদন বানান। একািধক মিডউেলর পিরকল্পনা তার ওপর বসেব; প্রিত�ট ধােপর ফল পৃথক থাকেব। 

৩. Public safety scorecard — action, ভাষা ও device অনুযায়ী পিরমাপ এখন �থেক সংগ্রহ করুন। যাচাইেয়র পর aggregate প্রকাশ করুন। 

৪. Model routing ও cost guard — বত�মান STT fallback-এ একািধক attempt আেছ। budget, timeout, kill switch ও fallback িহেসেব অগ্রািধকার িদন। 

৫. IVR/SMS — পরবত� �টিলেফান চ�ােনল। ওেয়েবর mic session চালুর পূব�শত� নয়। 

৬. Offline/on-device — reviewed public help ও cache আেগ। device-এ STT/�ছাট মেডেলর �ৃিত, ব�াটাির ও �গাপনীয়তা আলাদা pilot-এ যাচাই করুন। 

6 

৭. BdSL library — অনুেমািদত সাইন িভিডও এবং AAC-�ক একই action catalogue-এর িবকল্প input/output করুন। 

৮. Community health worker mode — িনেয়া�জত ব�বহারকারীর role ও consent সীমানা যাচাই কের আলাদা pilot। 

৯. Public MCP server — প্রকাশ� reviewed তেথ�র integration পরবত� পয�ােয়। private write tool প্রকাশ করার প্রেয়াজন �নই। 

১০. FHIR/DHIS2 — partner ও data mapping প্রস্ **ত** ু হেল interoperability প্রকল্প। voice save প্রথেম িনজস্ব record-এ যাচাই করুন। 

১১. District insights — aggregate privacy ও �ছাট group disclosure review-এর পের িবেবচ�। 

১২. প্রসেবর পর ৪২ িদন — Jibonrekha episode, baby linkage ও Shusthota context-এ পরবত� content ও task coverage। 

১৩. Apa-র িনজস্ব কণ্ঠ — সম্মত voice talent, উচ্চারণ যাচাই ও খরচ �মেপ TTS upgrade। এখন িবদ�মান readaloud রাখুন। 

১৪. Clinical governance board — প্রকােশর আেগ reviewed content, version, reviewer ও জরুির িনয়েমর মািলক িনধ�ারণ করুন। 

১৫. Validation study — মা ও প্রিতবন্ধী ব�বহারকারীর বাস্তব task completion মাপুন। clinical outcome দািব করেত আলাদা partner/ethics ও evidence প্রেয়াজন। 

## **৮ • যাচাই �শষ হওয়ার সংজ্ঞা** 

প্রিত�ট action-এর evidence-এ রাখুন: build/commit, account role, আেগর অবস্থা, বাংলা ও English command, expected fields, শুিনেয় বলা preview, user correction, API বা local effect, পেরর screen/reload-এর ফল ও ব�থ�তার screenshot। নত�ন action চালু হেল “এখােন কী বলেত পাির?” তািলকা আপেডট হেব। manual control inventory-এর প্রিত�ট সািরর ফল ত�লুন। শুধু route �খালা, transcript �ঠক হওয়া বা model-এর “হেয় �গেছ” �লখা িদেয় �কােনা write পাশ করেব না। 

মূল উৎস: পযােলািচত GitHub revision� · লাইভ পহর্র · মাইেক্রােফান অনমিত ও HTTPSু <u>। স্থানীয় উৎস:</u> PROHOR_09_Prohor_Voice.pdf, PROHOR_10_Advanced_Upgrades.pdf, PROHOR_VOICE_AI_ROADMAP.md, kit index ও মিডউল নিথ। Kit index-এ ০৫ বু�ঝ আেছ, সরবরাহ করা kit folder-এ PDF-�ট �নই। তার বদেল সমান্তরাল prohor-current-to-end �ফা�ােরর “PROHOR Bujhi - Finalist Audit and Roadmap.pdf” এবং বত�মান source ব�বহার কেরিছ। 

## **পিরিশষ্ট ক • মিডউল PDF-এর প্রিত�ট upgrade সাির** 

মূল ID রাখা হেয়েছ যােত দেলর �কউ এক�ট upgrade-ও হািরেয় না �ফেলন। এগুিল উৎেসর প্রস্তাব। বত�মান বাস্তবায়েনর প্রমাণ অধ�ায় ১ ও ৪-এ �দওয়া আেছ। F নম্বর মিডউলেভেদ আলাদা। 

### **Adapt • 12 সাির** 

- **F1** Preference field map, account isolation, shared-device reset Fix 

- **F2** Settings never lose her place (draft, focus, dialog survive any change) Fix 

- **F3** Header labels follow language; account state shown correctly Fix 

7 

- **X1 + A2** Prohor Voice circle on every page (spec in PDF 09) AI + access 

- **A1** “Tell us how you like it”: set up by talking or typing, preview each change AI 

- **A5** Access Card for the clinic: bilingual, printable, QR AI-assisted 

- **M5** “Apa” warm voice and words: one copy guide for every screen Motherly 

- **M-Q** Quiet mode: fewer prompts and softer presentation, chosen by her, never inferred Motherly 

- **A4** “What can I do on this page?”, read aloud, focus moves to the main action AI-assisted 

- **B14** AAC prediction: after the first symbol, likely next symbols first Access 

- **A6** Easy Read authoring: AI drafts offline, a person approves, nothing generated live AI (offline) 

- **A3** Gentle hints: suggest larger text once after repeated zoom, never change it alone Access 

### **Barta • 17 সাির** 

- **F1** Turn the model on in production with a paid tier; remove the :free -only lock 

- **B1** Semantic retrieval: approved chunks in pgvector, merged with today's keyword match 

- **B2** Grounded composer + verifier: every sentence tied to a retrieved chunk, unsupported sentences dropped 

- **T1** “How this answer was made” trace under every answer 

- **B5** Never empty-handed: after abstain, Save for my visit · Find care · Ask my health worker 

- **B6** Urgent card actions: Call 999 · Nearest maternity care · Tell my person (consented) 

- **B7** Report questions → Bujhi: explain what a test measures, never judge her value 

- **B3** Context within the session: last three questions, not stored 

- **B18** Evaluation harness: 160 bilingual prompts + red-team set, run on every PR 

- **B9** Warm opener for worry, sadness, loneliness, then facts, then Shusthota / support 

- **B4** Week-aware answers (opt-in, week only, never clinical values) 

- **M6** “This week, for you”: a 60-second Bangla audio note, grounded 

- **B10** Hands-free voice loop with barge-in (see PDF 09) 

- **B17** Unanswered-question insights: opt-in, redacted, clustered for reviewers 

- **B12** Picture answers for key actions (human-approved symbols) 

- **B16** “Did that make sense?” one-tap teach-back 

- **B11 / B13** Regional dialects; BdSL answer videos with the Deaf community 

### **Shonket • 11 সাির** 

- **F1** One request path; statuses exact; demo receiver labelled Fix 

- **F2** Help reachable signed out, offline, model off; last-reviewed date shown Fix 

- **S3** “What to say on the phone” card, filled from her profile, read aloud or shown on screen Template 

- **M2** Family Card : warning signs with pictures, 999, her chosen facility; share or print Motherly 

- **B6** Urgent card actions from Barta land here: Call 999 · Nearest care · Tell my person Link 

- **S1** Find the right warning page from her words, voice or symbols (gate first; show all signs if unsure) AI-assisted 

- **S2** Concern-to-message draft: her words → a short structured note with source spans AI 

8 

- **M8** Emergency info card : opt-in, offline, QR Motherly 

- **M9** Picture danger signs : original pictograms, also in AAC Access 

- **S4** Offline warning pages and audio cached by the service worker Access 

- **S5** Provider queue: two-line summary and her preferred contact method, rules-only flags AI-assisted 

### **Jibonrekha • 14 সাির** 

- **F1** One dating calculator for Today, guide and pack; past_edd and unknown states Fix 

- **F2** Scope Today, recent visit and pack to the selected pregnancy and subject Fix 

- **F3** Cursor paging; correction chains loaded per record Fix 

- **F4** Profile edit with op key + expected version; readable conflict Fix 

- **F5** Bengali digits and “১২০/৮০” accepted; one BP transaction Fix 

- **M-AB** Birth transition, after-birth Today, quiet outcome path Motherly 

- **J1** Speak an entry: one sentence → editable draft card → her Save AI 

- **M-NC** Next check-up strip with what to bring Motherly 

- **M-BRP** Birth Readiness Plan (5 elements) Motherly 

- **M-MV** Baby movement check : awareness, never reassurance Motherly 

- **J3** Visit summary draft: what changed since last visit, every line sourced AI 

- **J5** Narrated timeline: rule-based text for charts Access 

- **J2** Ask my records: answers only from her saved entries, linked AI 

- **J4, J6** ANC/EPI card photo to draft; reminders she switches on AI 

### **Shusthota • 11 সাির** 

- **F1** Diary boundary enforced in API, share, print and telemetry; two-role denial test Fix 

- **F2** Truthful save: readback, event vs server time, op keys on hydration/habit events Fix 

- **F3** Today / History / Diary layout; one question at a time; one- tap skip Fix 

- **W4** Safety net : the Barta safety gate runs on the phone over diary and notes Safety 

- **W1** Voice diary : speak, review the text, save privately Access 

- **M-L** Letters to my baby : a private diary mode, kept as a keepsake Motherly 

- **M-Q** Quiet mode and loss-sensitive pause shared with Adapt Motherly 

- **W2** My recap : counts and dates from check-ins she selects AI-assisted 

- **W3** Breathing with Apa : reviewed audio + visual circle Access 

- **W6** Reminders that learn her time of day, on device Rules 

- **W5** Validated EPDS questionnaire (Bangla) only with a clinical partner Screening 

### **Poth • 10 সাির** 

- **F1** Directory mode visible and tested; legacy path kept until consumers move Fix 

- **F2** Evidence ladder on every card: identity · mapped · reported · reviewed · unknown Fix 

- **F3** District unknown stays unknown; straight-line distance labelled; list works without map Fix 

- **F4** Access review states: pending, approved, expired, revoked, with dates Fix 

9 

- **P1** Search in your words → filter chips she can change AI-assisted 

- **M-W** “This is where I'll give birth” → Birth Readiness Plan Motherly 

- **P2** Visit prep: what to bring, what to ask, what to confirm by phone, Access Card attached AI-assisted 

- **M-C** Call-ahead script : the questions to verify before travelling Motherly 

- **P3** Access-evidence review helper: AI suggests tags, a human approves AI-assisted 

- **P4** Step-by-step text and voice directions, only from data that exists Access 

### **Bondhon • 11 সাির** 

- **F1** Two-account proof of the projection; preview = receiver view Fix 

- **F2** Expiry/revoke checked on every read; tabs revalidate; no stale render Fix 

- **F3** Request, access and availability as three separate states; synthetic labelled Fix 

- **F4** Diary, chats, unconfirmed OCR excluded at the API; message-only share allowed Fix 

- **N5** Before you share : who, what, until when, how to stop Template 

- **N1** Handoff draft from her selected rows only, each line sourced AI 

- **N2** Make the reply simple : original always visible AI 

- **M-F** Share my plan and Family Card with my people Motherly 

- **N4** Supporter guide for husbands and family AI-assisted 

- **N6** Reply by AAC symbols or voice in a request thread Access 

- **N3** Provider-side tone draft for replies AI 

### **Bujhi • িবকল্প নিথ** 

পাঁচ পৃ�ার finalist audit-এর scope, বত�মান workflow ও finding, evidence-linked extraction contract, build plan এবং release evidence অধ�ায় ৪-এর বু�ঝ flow-�ত প্রেয়াগ করুন। প্রিত�ট proposed row-�ত source span, unit, uncertainty, subject ও review state রাখুন। ছিব �তালা, manual/voice input, OCR, িনেজর সংেশাধন ও commit আলাদা test case। 

## **পিরিশষ্ট খ • বত�মান server handler িদেয় কাজ �মলােনা** 

িনেচর path ও method পয�ােলািচত checkout �থেক �নওয়া। এগুিলর িকছ� বহু ধরেনর operation �নয়, আবার িকছ� provider বা reviewer-এর জন�। প্রিত�ট method-এর schema ও role বজায় �রেখ অধ�ায় ৩-এর catalogue পূরণ করুন। এগুিল লাইেভ voice-enabled বেল গণ� করা হয়িন। �লাকাল greeting, filter, focus, playback, export ও frontend-only কােজর জন�ও আলাদা সাির লাগেব। 

- **ai** POST /api/ai/barta-audio · POST /api/ai/chat · POST /api/ai/transcribe · POST /api/ai/voice-intent 

- **care-recipients** GET /api/care-recipients 

- **care-records** GET /api/care-records 

- **care-requests** POST /api/care-requests/[id]/close · GET /api/care-requests/[id]/coordination · GET /api/care-requests/[id]/events · POST /api/care-requests/[id]/messages · POST /api/care- 

- requests/[id]/revoke · GET /api/care-requests/[id] · POST /api/care-requests/[id]/shonket-revoke · POST, GET /api/care-requests 

- **consents** POST /api/consents/[id]/revoke · POST /api/consents 

- **diary** GET, POST /api/diary 

10 

- **hydration** GET, POST /api/hydration 

- **jibonrekha** GET, POST /api/jibonrekha 

- **notifications** GET, PUT /api/notifications/preferences 

- **poth** GET, POST /api/poth/access-evidence/review · GET /api/poth/access-evidence · GET /api/poth/facilities · GET /api/poth/nearby 

- **preferences** GET, PATCH /api/preferences 

- **provider** POST /api/provider/requests/[id]/acknowledge · POST /api/provider/requests/[id]/open · POST /api/provider/requests/[id]/respond · GET /api/provider/requests 

- **reports** POST /api/reports/commit · POST /api/reports/reviews 

- **tts** POST /api/tts/cartesia 

- **wellness** GET, POST /api/wellness/activity-preferences · GET, POST /api/wellness 

- **wellness-habit-events** GET /api/wellness-habit-events 

- **wellness-habits** GET, POST /api/wellness-habits/[id]/events · GET, POST /api/wellness-habits 

11 

