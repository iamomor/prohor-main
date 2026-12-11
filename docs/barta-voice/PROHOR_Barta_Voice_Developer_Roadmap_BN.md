# **বাত�া • একবার মাইক �চেপ পুেরা কেথাপকথন** 

প্রহর ভেয়স অ�ািস��ান্ট | বাত�া মিডউেলর বাস্তবায়ন িনেদ�িশকা | ৫ িডেসম্বর ২০২৬ 

## **০১ • মা কী করেত পারেবন** 

মা ড�াশেবােড� মাইক �চেপ বলেলন, “�হই প্রহর, বাত�ােক �জে�স কেরা, ANC বলেত কী �বাঝায়?” বাত�া খুলেব, প্রশ্ন�ট �ঠক একবার পাঠােনা হেব, উত্তর পদ�ায় �দখা যােব এবং স�ক্রয় ভেয়স �সশেন �শানা যােব। মা এরপর “সূত্রটা কী?”, “পেরর প্রশ্নটা কেরা” বা “থােমা” বলেত পারেবন। সমিথ�ত �াউজাের এই পুেরা যাত্রায় প্রথম মাইক চাপার পর আর �পজ, Send, �স্পকার বা মাইক �বাতাম খুঁজেত হেব না। প্রথমবােরর browser permission আলাদা। 

**িতন�ট িনেদ�েশর িতন�ট ফল।** “বাত�া �খােলা” শুধু বাত�া খুলেব। “বাত�ায় �লেখা, ANC কী” খসড়া রাখেব। “বাত�ােক �জে�স কেরা, ANC কী” সেঙ্গ সেঙ্গ পাঠােব। স�ক্রয় বাত�া কেথাপকথেন সাধারণ প্রশ্নও পাঠােব। শুধু “বাত�ােক �জে�স কেরা” বলেল প্রহর বলেব “কী জানেত চান?” পেরর বাক� সরাসির পাঠােব। স্পষ্ট askএর পের “পাঠাব?” �জে�স করার প্রেয়াজন �নই। 

**উত্তর �শানার পর।** “ি�তীয়টা” বলেল প্রহর সদ� পেড় �শানােনা তািলকার ি�তীয় িবকল্প �নেব। “দুই নম্বর সূত্র” বলেল �সই উত্তেরর সূত্র �নেব। “না, খসড়াটা বদলাও” বলেল অসে�িরত �লখা বদলােব। ইিতমেধ� পাঠােনা প্রেশ্নর সংেশাধন নত�ন turn িহেসেব �দখােব। এেত মা জানেবন �ঠক �কান কথার উত্তর িতিন শুনেছন। 

**সবার জন� ব�বহােরর পথ।** হাত ব�বহার করেত অসুিবধা হেল আেরকবার চাপা ছাড়াই follow-up �নওয়া এই িফচােরর মূল শত�। দীঘ� িবরিতেত কথা বলেল অেপক্ষা বাড়ােনা যােব। একবাের এক�ট প্রশ্ন করা হেব। কম �শােনন এমন ব�বহারকারীর জন� একই কথা �লখা থাকেব। কথা বলেত অসুিবধা হেল ছিব, �লখা, ��ইল বা িবদ�মান সহায়ক ইনপুট িদেয় একই জায়গা �থেক চালােনা যােব। 

**�ডিলভািরর সীমা।** এ�ট বাত�ার জন� �ডেভলপারেক �দওয়ার specification। বাত�ার �ভতর �থেক পেরর মিডউেল �পৗ�ছােনা পয�ন্ত িনেদ�শ আেছ। অন� মিডউেল নত�ন কায�ক্রম বা নত�ন backend �তিরর কাজ পেরর পয�ােয়র। পেরর পাতাগুিলেত লাইেভ �দখা ফল, বত�মান code contract ও নত�ন আচরণ িচিহ্নত আেছ। 

1 

PROHOR / BARTA 

## **০২ • লাইভ অিডেট �যখােন মােয়র হাত লােগ** 

**১. প্রশ্ন ও উত্তর।** সাইন-ইন করা /app/ask-এ বাংলা starter “ANC বলেত কী �বাঝায়?” �বেছ িনেল কথা�ট প্রেশ্নর ঘের বেসেছ। “বাত�ােক �জে�স করুন” চাপেল অেপক্ষার বাত�া এেসেছ। পের উত্তর, এক�ট WHO সূত্র এবং দু�ট বাক� সূেত্র �মলার trace �দখা �গেছ। সূেত্ **র** িবস্তািরত খুেল প্রকাশনার িশেরানাম ও WHO/RHR/16.12 সংস্করণ �দখা �গেছ। পেরর প্রস্তািবত প্রশ্ন বাছেলও composer ভেরেছ। আলাদা কের পাঠােনার পের ি�তীয় উত্তর এেসেছ। 

**২. একই প্রশ্ন ��াবাল সহকারীেক।** প�ােনেলর িলিখত command input-এ “Ask Barta what ANC means” িদেল “বুঝেত পািরিন” এেসেছ। “What is antenatal care?” িদেল বাত�ার ঘের প্রশ্ন�ট বেসেছ এবং “বাত�ায় খসড়া �তির হেয়েছ। �দেখ িনেজ পাঠান।” �দখা �গেছ। প্রথম�টর জন� explicit ask intent, ি�তীয়�টর জন� session-aware submit দরকার। প�ােনেল command িলেখ চালােনায় এই পরীক্ষা speech recognition-এর গুণমান �থেক স্বাধীন। 

**৩. ছিব িদেয় প্রশ্ন ও clarification।** ছিব প�ােনেল Headache িচহ্ন �বেছ “আমার প্রেশ্ন �যাগ করুন” চাপেল খসড়া হেয়েছ “আমার মাথাব�থা করেছ।” বাত�ার �বাতােম পাঠােনার পর িতন�ট সমেয়র িবকল্প এেসেছ। “প্রসেবর পের” �বেছ পাঠােল বাত�া আেগর মাথাব�থার প্রসঙ্গ �রেখই উত্তর িদেয়েছ। প্রস্তািবত voice flow-�ত একই িবকল্প�ট মুেখ বলাই যেথষ্ট হেব। 

**৪. শত�সােপক্ষ ফল।** ইংের�জেত C-section প্রেশ্ন বাত�া তার সীমা জািনেয়েছ এবং িচিকৎসকেক করার প্রেশ্নর তািলকা িদেয়েছ। “Save all to my visit” চািলেয় এই ট�ােব রাখার সফল বাত�া ও পেথ তািলকা �দখার িলংক �পেয়িছ। ডায়াপার বদেলর প্রেশ্নর প্রস্তািবত বাক� পা�ঠেয় “Pictures and videos” খুলেল NHS-এর resource এবং আলাদাভােব YouTube িভিডও load করার �বাতাম পাওয়া �গেছ। 

**৫. অন� িনয়ন্ত্রণ।** live UI-�ত কথার ভাষা ও উত্তেরর ভাষার আলাদা selector, speaker, feature status, গভ�াব�া/জে�র পেরর প্রশ্ন, প্রেবশগম�তার িবষয়, আরও প্রশ্ন, িনেদ�শনার �লখা এবং mic help �দেখিছ। বাংলা UI-�ত খািল draft-এর auto mic hint িছল English। প�ােনল জািনেয়েছ এই �াউজােরর wake listening িডভাইেস চেল না। সাইন-ইন অব�ায় /ask খুলেল /app/ask এেসেছ। 

**প্রমােণর সীমা।** উপেরর কাজগুিল আসল ওেয়বেপেজ কৃ�ত্রম উদাহরণ িদেয় করা। �ফােনর আসল mic, audible playback, রা�ত্রকালীন UI, anonymous session, OS dialer, third-party playback ও সব error branch সরাসির চালােনা হয়িন। শত�সােপক্ষ কাজগুিলর আচরণ �কােড িমিলেয়িছ। বত�মান GitHub HEAD d87e925; Vercel-এর deployment SHA স্বাধীনভােব িন��ত হয়িন। িতন�ট Barta unit suite-এ ১৩/১৩ পাস হেয়েছ। এগুিল voice-to-answer acceptance ফল নয়। 

2 

PROHOR / BARTA 

**০৩ • কমাে�র অিভধান ও িস�ােন্তর ক্রম** 

**B01 · প্রেবশ।** “বাত�া �খােলা / Open Barta” → mother route /app/ask, public route /ask। composer প্রস্ **ত** ু হেল “কী জানেত চান?” UI �য ভাষায় আেছ �সই ভাষায় বলুন। “এই �পেজ কী করা যায়?” বলেল �সই মুহূেত� চালােনা যায় এমন িতন�ট কাজ আেগ �শানান, বািকগুিল “আরও” বলেল িদন। 

**B02 · প্রশ্ন করা।** “বাত�ােক �জে�স কেরা ANC কী”, “বাত�ােক বেলা ANC কী?”, “Ask Barta what ANC means”, “Barta-ke jiggesh koro ANC ki” → barta.ask। সেম্বাধন সিরেয় প্রেশ্নর মূল অংশ অপিরবিত�ত রাখুন। “আিম িক এটা করেত পাির?”-�ত ‘এটাʼর িনভ�রেযাগ� পূব�প্রসঙ্গ না থাকেল আেগ “�কান কাজ�টর কথা বলেছন?” িনন। সরাসির �জে�স করা িশক্ষামূলক প্রেশ্ন আলাদা অনুেমাদন চাইেবন না। 

**B03 · �লখা ও সম্পাদনা।** “শুধু িলেখ রােখা / Draft only”, “�শষ বাক� বাদ দাও / Remove the last sentence”, “এর সেঙ্গ �যাগ কেরা / Append”, “সবটা বদেল … / Replace the draft with …” → িনিদ�ষ্ট draft revision বদলােব। স্পষ্ট “এটা পাঠাও / Send that draft” তেবই �সই �লখা একবার পাঠােব। পুেরােনা draft �রেখ অন� প্রশ্ন করেল স্বতন্ত্র প্রশ্ন পা�ঠেয় draft পুনরুদ্ধােরর ব�ব�া রাখুন, অথবা সংঘাত হেল কথায় পছন্দ িনন। নীরেব জুেড় পাঠােনা যােব না। **B04 · পেরর প্রশ্ন।** বাত�ার স�ক্রয় �সশেন “এর মােন কী?”, “what happens at the visit?” সরাসির follow-up। সব�েশষ clarification যিদ প্রসেবর সময় জানেত চায়, “প্রসেবর পের / after delivery” �বধ পূণ� উত্তর। নত�ন কের “�হই প্রহর” বা “বাত�ােক �জে�স কেরা” বলেত হেব না। pending clarification-এর বাইের একা “হ�াঁ” িদেয় নত�ন প্রশ্ন পাঠােবন না। 

**B05 · পছন্দ করা।** “কী কী িবকল্প আেছ / Read my options”, “প্রথমটা �জে�স কেরা / Ask the first one”, “শুধু তৃতীয়টা িলেখ রােখা” → current list ID + option ID। শুধু দৃশ�মান বা সদ� উচ্চািরত তািলকা �থেক resolve করুন। দু�ট তািলকা থাকেল “সূত্র, নািক পেরর প্রশ্ন?” �জে�স করুন। সংখ�া, বাংলা অঙ্ক, ordinal ও Banglish সমথ�ন করুন। 

**B06 · কথার িনয়ন্ত্রণ।** “একট� দাঁড়াও” listening pause; “আবার শুেনা” resume; “উত্তর বলা থামাও” playback stop; “প্রহর বন্ধ” পুেরা session stop। “আরও ধীের / slower”, “আেগর উত্তরটা আবার” িনিদ�ষ্ট turn-এর playback বদলােব। এগুিলর এক�টও নত�ন chat POST করেব না। 

**ব�াখ�ার ক্রম।** জরুির িনয়ম → stop/cancel → স�ক্রয় প্রেশ্নর জবাব বা িনিদ�ষ্ট UI action → explicit draft/ask → স�ক্রয় বাত�ায় সাধারণ প্রশ্ন → ঐ��ক model fallback → এক�ট �ছাট clarification। উদ্ধৃত “থােমা শেব্দর মােন কী?”-�ক stop ভাবেবন না। transcript-এর “পা�ঠও না” �যন send trigger না কের। অেচনা paraphrase-এ raw command-�ক স্বা��প্রশ্ন িহেসেব পাঠােবন না। 

3 

PROHOR / BARTA 

## **০৪ • প্রেশ্নর ঘর, িবষয় ও সহায়ক ইনপুট** 

**B07 · িবষয়তািলকা।** starter, pregnancy, after birth, accessibility/support এবং More questions একই বত�মান topic catalogue �থেক িনন। “প্রেবশগম�তার প্রশ্নগুেলা �শানাও” বলেল group খুলেব, প্রথম কেয়ক�ট পড়েব; “পেররগুেলা”, “গু�টেয় নাও” কাজ করেব। “হুইলেচয়ার িনেয় যাওয়ার প্রশ্নটা কেরা” প্রদিশ�ত canonical প্রশ্ন পাঠােব। “শুধু বােছা” composer-এ বসােব। তািলকা Adapt preference-এ িফ�ার হেল filtered list-ই ordinal-এর িভিত্ত। 

**B08 · ছিব িদেয় বাক�।** “ছিব িদেয় বলব” → picture panel খুলুন। ভাষা ও category বদল, symbol select/deselect, িনব�ািচত নাম �শানা, undo, clear, order earlier/later, remove, �তির বাক� সম্পাদনা, generated phrase িফিরেয় আনা ও insert—সব AACComposer-এর একই operation িদেয় করুন। “মাথাব�থার ছিবটা নাও” → িনব�ািচত িচহ্ন এবং বাক� readback; “আমার প্রেশ্ন �যাগ কেরা” → draft; “এখন বাত�ােক �জে�স কেরা” → একবার submit। শুধু িচহ্ন বাছায় send হেব না। 

**B09 · সংরিক্ষত বা বড় খসড়া।** AAC draft থাকেল “আেগর ছিবর বাক�টা �যাগ কেরা” অথবা “সিরেয় দাও”। ১২০০ অক্ষর ছাড়ােল বত�মান held-text flow-�ত বািক থাকা কথা�ট জািনেয় সম্পাদনা বা বািতল িনন। ৩০০ অক্ষেরর global command truncation-এর আেগ পুেরা question payload আলাদা করুন। প্রশ্ন দীঘ� হেল পুেরা বাক� রাখুন অথবা সংেক্ষপ করেত বলুন। নীরেব �শষ অংশ �কেট send করা যােব না। 

**B10 · ভাষার িতন�ট অথ�।** interface language, recognition language এবং answer language আলাদা রাখুন। “আিম বাংলায় বলব, উত্তর ইংের�জেত দাও” বলেল প্রথম�টর প্রেয়াজন ছাড়াই অন� দু�ট বদলােব। auto-�ত খািল draft হেল বত�মান বাংলা UI/session preference ধরুন বা একবার ভাষা �জেন িনন। আেগর turn-এর ভাষা ও sources অপিরবিত�ত রাখুন। “ইংের�জেত বেলা” বত�মান উত্তরেক পড়েত চাইেছ, নািক পেরর উত্তেরর ভাষা বদলােত চাইেছ তা প্রসঙ্গ �থেক �বাঝা না �গেল একবার �জে�স করুন। অনুবােদর অনুেমািদত উৎস না থাকেল নত�ন িচিকৎসািবষয়ক বাক� �তির করেবন না। 

**B11 · দুই মাইেকর আলাদা কাজ।** composer-এর “�লখার বদেল বলুন” আজ explicit stop-সহ dictation কের। এই control-এর পুেরােনা আচরণ রাখুন। global assistant-এ একবার tap কের স�ক্রয় কেথাপকথন শুরু হেব। concurrent mic owner এক�টই। existing dictation চলেল �স�ট finalize/cancel কের তেবই প্রশ্ন পাঠান। interim transcript পদ�ায় �দখা �যেত পাের; মিডউেল submit হেব একবার final হেল। 

**B12 · অন� input ও িনেদ�শনা।** emoji বা AAC-�থেক �তির বাক� একই chat contract পােব। সহায়ক ট�ল, ��ইল, ইশারা/িলিখত সহায়তা খুেল িনধ�ািরত �লখা �ফরত এেল draft িহেসেব িনন। “বাত�ার িনয়ম শুিন”, 

“�লখাটা �দখাও”, “ভেয়স সাহায� �খােলা”, “�কান সুিবধা চালু?” যথাক্রেম guide audio, transcript, mic help এবং feature-status section �দখােব। input mode বদলােল focus ও খসড়া রক্ষা করুন। গাইেড composer dictation এবং নত�ন assistant ask-এর িনেদ�শ আলাদা কের িলখুন। 

4 

PROHOR / BARTA 

## **০৫ • উত্তেরর প্রিত�ট অব�ায় পেরর কাজ** 

**B13 · সূত্রসহ উত্তর।** grounded হেল একই validated answer UI-�ত রাখুন, তার উপেযাগী speech text একবার পড়ুন। “ি�তীয় বাক�টা আবার” → �সই turn-এর claims বা দৃশ�মান বাক�। “এই কথার সূত্র কী?” → claim.chunkId িদেয় �ঠক citation। “প্রথম সূেত্ **র** িবস্তািরত” → publisher, title, locator, version/year যা আেছ তা পড়ুন। “মূল উৎস �খােলা” → ওই citation-এর যাচাইকৃত URL। source list-এ �নই এমন নম্বের কয়�ট আেছ জানান। source text-এর িনেজর িনেদ�শেক voice command ধরা যােব না। 

**B14 · িবস্তািরত, িমিডয়া ও ব�বহৃত তথ�।** “উত্তরটা কীভােব �তির হল?” → দৃশ�মান safety/source/claim trace। “আমার �কান তথ� ব�বহার হেয়েছ?” → context trace এবং চাইেল My information link। “ছিব বা িভিডও আেছ?” → এই citation-এ যুক্ত resource-এর title, ভাষা, publisher পড়ুন। “ছিব �দখাও/লুকাও”, “িভিডও �খােলা/বন্ধ কেরা”, “প্রকাশেকর �পজ �খােলা” পৃথক action। third-party embed ব�বহারকারীর অনুেরােধ load হেব। browser নত�ন tab আটকােল বত�মান screen-এ focus�যাগ� link িদন। 

**B15 · clarification, conversation, abstained।** clarification-এ message সংেক্ষেপ পড়ুন, সেব�াচ্চ িতন�ট returned suggestion ক্রেম িদন, শুনুন এবং followUpContext বজায় রাখুন। conversation-এ message পড়ুন ও পেরর কথা িনন। insufficient evidence, outside scope বা sources unavailable হেল approved message, িবদ�মান পেরর িবকল্প, find care বা visit list িদন। “আেরকবার বেলা” পুেরােনা ফলই পড়েব। model িদেয় িবকল্প clinical answer িলিখেয় আনেবন না। 

**B16 · জরুির বা মানিসক সহায়তার পথ।** urgent_care/crisis_support হেল সাধারণ audio থািমেয় existing reviewed জরুির বাত�া ও UI আেগ �দখান। ৯৯৯-এর control, অনুেমািদত helper থাকেল িনিদ�ষ্ট contact, আর Find care বা Warning signs-এ ব�বহারকারীেক �পৗ�েছ িদন। wellbeing/warm opener থাকেল reviewed calm link পড়ুন। “মানুেষর সাহায� চাই” care page খুলেব। �কবল link �খালা হেয়েছ, নািক িডভাইস কল কেরেছ তা আলাদা �ঘাষণা করুন। test-এ mock dialer; বাস্তব কল বা অন�েক বাত�া পাঠােনােক বাত�ার সফল ask িহেসেব গণনা করেবন না। 

**B17 · পেরর ধাপ ও িভ�জট তািলকা।** “এই প্রশ্নটা ডাক্তােরর জন� রােখা” → saveVisitQuestion(question)। “উত্তেরর িনেচর সব প্রশ্ন রােখা” → careLinks.questions অথবা caesareanQuestions। শুধু এই tab-এর sessionStorage-এ সেব�াচ্চ ২০�ট প্রশ্ন, একই �লখা ি�তীয়বার রাখেল duplicate হেব না। “যা �রেখিছ �দখাও” → িবদ�মান Poth visit list link। storage বন্ধ, তািলকা পূণ� বা আংিশক batch save হেল যত�ট রাখা �গেছ বলুন। account-এ save বা ডাক্তারেক পাঠােনা হেয়েছ এমন দািব করেবন না। 

**B18 · ইিতহাস, রাত ও ব�থ�তা।** “আেগর প্রশ্ন/উত্তর �শানাও” → tab-এর in-memory turn; “কেথাপকথন মুেছা” → �কান conversation মুছেব জািনেয় spoken yes/cancel। “নত�ন প্রশ্ন” history অক্ষত �রেখই শুরু হেত পাের। night companion �ানীয় ২২টা–৬টায় active থাকেল �ছাট উত্তেরর পর “পুেরাটা পেড়া” বা “রােতর �মাড বন্ধ” িদন। not_connected, 429, timeout বা malformed response-এ খসড়া রাখুন। “আবার �চষ্টা কেরা” service retry; “আবার �শানাও” �কবল playback retry। 

5 

PROHOR / BARTA 

## **০৬ • �কােড সংেযােগর স�ঠক জায়গা** 

**১. Parser।** src/features/voice/voice-commands.ts-এ explicit ask, draft ও send-current-draft পরীক্ষা �যাগ করুন। src/features/voice/ProhorVoice.tsx-এর generic unknown-question→write fallback-এর আেগই Barta conversation resolution বসান। src/features/voice/voice-actions.ts-এ নত�ন barta ask action ও approved route িদন। আজেকর start_draft semantics বদলােল সাধারণ dictation �থেক ভ�েল send হেত পাের। 

**২. Route �পিরেয় কাজ।** src/features/voice/voice-handoff.ts-এ আলাদা one-shot ask handoff িদন। বত�মান ব�ব�ায় pending item memory-�ত থােক, সেব�াচ্চ ৬০ �সেকন্ড �বধ, route বদলােল অপ্রেযাজ� item বাদ পেড়। প্রস্তািবত envelope-এ id, sessionId, targetPath, action, payload, createdAt রাখুন। আেগই বাত�ায় থাকেল subscribe, অন� route-এ থাকেল mount-ready হওয়ার পর consume। render initializer-এ �কােনা POST নয়। consume করার আেগই ready handler থাকেত হেব। 

**৩. প্রকৃত submit।** src/features/barta/BartaChatStarter.tsx-এর submit(event) �থেক একই module-এ submitQuestion(text, origin, commandId) আলাদা করুন। manual form তার বত�মান value পাঠােব; global voice final text সরাসির পাঠােব। setQuestion(text) কের �সই মুহূেত� পুেরােনা React state পড়েবন না। validation, busy guard, pendingRequest ref, abort, timeout, result parsing, turns update, context update ও error recovery উভয় পেথই এক হেব। 

**৪. Form-এর existing side effect।** src/features/barta/BartaEducationChat.tsx form wrapper mic চালু থাকেল submit আটেক �দয়, speaker on হেল প্রশ্ন পেড়, তারপর onSubmit ডােক। refactor-এর সময় guard ও audio responsibility-ও shared path-এ িনন। voice প্রশ্ন উচ্চারণ করা হেয়েছ বেল তােক ি�তীয়বার পুেরা প্রশ্ন শুনেত বাধ� করেবন না। পুেরােনা manual speaker behavior পরীক্ষা করুন। textarea-�ত Enter নত�ন লাইন কের; native Send button-এর activation-ই form submit। কৃ�ত্রম keypress বা DOM selector িদেয় Enter অনুকরণ করার প্রেয়াজন �নই। 

**৫. API।** src/app/api/ai/chat/route.ts-এ বত�মান POST body ব�বহার করুন। উদাহরণ: `{"question":"ANC` বলেত কী �বাঝায় `?","language":"bn","retention":{"mode":"ephemeral"}}` । সব�েশষ grounded citation থাকেল previousChunkId এবং সব�েশষ clarification-এর উপযুক্ত followUpContext থাকেল �সই fixed context পাঠান। raw history, account profile, sources-এর পূণ লখা বা mic audio এই POST-এ �দেবন না। **�** src/lib/contracts/barta.ts িদেয় response যাচাই করুন। 

**৬. ফল �ফরত �দওয়া।** প্রস্তািবত module event-এ commandId, turnId, result.status, language ও available option/citation IDs রাখুন। actual UI turn commit হওয়ার পরই �সই result-এর speech চালু হেব। “এক �সেকন্ড অেপক্ষা করুন” বলার পর GET কের screen scrape করার দরকার �নই। result না এেল accepted বা checking �বাঝান। আেগর turn-এর late result �যন চলিত প্রেশ্নর audio না চালায়। 

6 

PROHOR / BARTA 

## **০৭ • মেডল, অিডও ও �সশন** 

**কােজর ‘হাতʼ �কান�ট?** OpenRouter চালু না থাকেলও “�জে�স কেরা”, “প্রথম সূত্র পেড়া” ও “থােমা” চলা উিচত। action চালােব প্রহেরর িনেজর handler। OpenRouter বা Gemini অেচনা ভাষা �বাঝার ঐ��ক সহায়তা �দেব। Whisper ভিবষ�েত শুধুমাত্র audio → text অংেশ বসেব। একই transcript িদেল provider পা�ােলও একই action ও Barta উত্তরপথ পাওয়া চাই। 

**বত�মান দুই integration।** /api/ai/voice-intent-এ opt-in Gemini bounded tools �বেছ �দয়। src/features/barta/openrouter-intent.ts আলাদা কাজ কের: সেব�াচ্চ আট�ট reviewed candidate �থেক matching keyword signals ও উদাহরণ �দেখ index/NONE �ফরায়; server key, free-model filter ও প্রিত attempt ২.২ �সেকন্ড timeout আেছ। এ�টেক command executor ভাবেল স�ঠক প্রশ্ন কখেনাই Send হেব না। 

**ি� OpenRouter ব�বহার করেত চাইেল।** িবদ�মান voice-intent server boundary-�ত provider adapter �যাগ করুন। default-এ deterministic commands; শুধু unknown, online, অনুেমািদত ও privacy-উপেযাগী হেল provider ডাকুন। cloud-এ minimal redacted intent phrase ও allowed action names িদন, full chat history নয়। model-এর জন� শুধু intent, reference ও literal text span অনুেমািদত। server schema + client context িমিলেয় িনন। model-�ক health answer, arbitrary URL, phone, recipient বা raw API call �তির করেত �দেবন না। 

**িনিদ�ষ্ট fallback।** tool-compatible free model বত�মােন account-এ উপলব্ধ িক না deployment-এ probe করুন; key browser bundle-এ যােব না। model output invalid, NONE, 429, 402, timeout বা key অনুপি�ত হেল সেব�াচ্চ এক�ট �ছাট clarification িদন। একই command আবার অন� provider-এ পা�ঠেয় একািধক action চালােবন না। metadata-�ত provider, latency, outcome ও error class যেথষ্ট। clinical question, transcript বা source content logs-এ রাখেবন না। 

**এক�ট স�ক্রয় কেথাপকথন।** idle → permission → listening → finalizing → resolve → ready-to-send → awaiting-answer → speaking → follow-up listening। �কােনা পয�ােয় cancel হেল পরবত� side effect আটকােব। speaking অব�ায় TTS �শষ হওয়ার signal �পেয় mic �ফরত িদন। অনুেমািদত echo-safe bargein থাকেল stop/interrupt আলাদা পেথ িনন। িনেজর TTS-�ক প্রশ্ন ধের �ফলেল test fail। microphone ও player-এর ownership Barta ও global controller-এর মেধ� এক জায়গায় সমন্বয় করুন। 

**িডভাইেসর পাথ�ক�।** wake word এবং প্রথম tap-এর পর সীিমত active session দু�ট আলাদা capability। foreground-এ ব�বহােরর সময় সম্মত server transcription িদেয় প্রিত�ট কথার �শেষ silence detection, finalization ও bounded follow-up পরীক্ষা করা যায়। পটভূিমেত server-এ সবসময় �শানা চালােবন না। tab hide, logout, permission revoked, session timeout বা অন� tab-এর ownership এেল track ছাড়ুন। িনিদ�ষ্ট �ফােন অিডও autoplay বা mic পুনরায় চালু করেত স্পশ� প্রেয়াজন হেল ওই device-�ক “পূণ� hands-free যাচাই হয়িন” �দখান। 

7 

PROHOR / BARTA 

## **০৮ • িনম�াণক্রম ও �ডেভলপােরর হস্তান্তর** 

**ধাপ ১ — baseline।** বত�মান commit-এ /ask ও /app/ask-এর existing composer-send, conversation-flow, pictures-entry ও prohor-voice test পড়ুন। normal typed submit, draft handoff এবং official ask command-এর বত�মান ব�থ�তা fixture করুন। প্রথেম command feed-এ final transcript িদন, যােত STT ব�থ�তা business logic আড়াল না কের। 

**ধাপ ২ — shared submit।** অধ�ায় ০৬-এর refactor কের আেগ manual suite পাস করান। একমাত্র inflight lock network call-এর আেগই িনন। validation ব�থ� হেল form ও spoken result একই কারণ �দখােব। handoff ID-এর consumed set session memory-�ত রাখুন। একই event দুইবার এেল এক�টই request/turn হেব। React StrictMode, same-page subscribe এবং route mount িতন�টই পরীক্ষা করুন। 

**ধাপ ৩ — প্রথম পূণ� িফচার।** বাংলা ও English explicit ask, draft-only, send-draft, bare ask এবং openonly চালু করুন। dashboard ও already-open Barta উভয় �থেক পরীক্ষা করুন। long question, unsaved draft, late navigation, unsupported option, empty final ও interim-only input �ঢাকান। প্রদিশ�ত canonical প্রশ্ন ও API payload যাচাই করুন। 

**ধাপ ৪ — reply ও follow-up।** validated response �থেক spoken reply �তির করুন। existing audioTicket/audioClipUrl ও buildBartaSpeechText/readReply ব�বহার করুন। Barta speaker ও global TTS-র মেধ� playback owner িনিদ�ষ্ট করুন। Adapt readAloud off, quiet, screen reader preference ও caption বজায় রাখুন। active session-এ stop/slow/repeat, clarification slot ও option selection পরীক্ষা করুন। microphone real-device loop এখন যুক্ত করুন। 

**ধাপ ৫ — সব দৃশ�মান কাজ।** B07–B18 প্রিত�ট action-এর জন� িবদ�মান callbacks িনবন্ধন করুন। dynamic target-এ turnId + itemId ব�বহার করুন। বত�মান render-এ অদৃশ�/disabled action dispatch হেব না। AAC, topic, context trace, sources, media, visit save ও night controls �শষ করুন। BartaCareSteps.tsx, BartaLearningResources.tsx, BartaAudioFile.tsx, AACComposer.tsx এবং features/shared/visit-questions.ts পুনঃব�বহার করুন। 

**ধাপ ৬ — ঐ��ক মেডল।** local command parity পাওয়ার পের model fallback পরীক্ষা করুন। Gemini, OpenRouter-free, provider-off—িতন অব�ােতই known commands-এর expected result অিভন্ন রাখুন। বাংলা/English/Banglish paraphrase-এ ভ�ল intent, timeout ও fallback �রকড� করুন। যেথষ্ট লাভ না থাকেল পরীক্ষামূলক adapter বন্ধ �রেখই core ship করা যােব। 

**ধাপ ৭ — staged release।** Barta voice execution-এর আলাদা rollout flag িদন। flag off-এ বত�মান global drafts ও manual UI কাজ করেব। staging-এ synthetic প্রশ্ন ও mock dialer; production smoke-এ harmless িশক্ষামূলক প্রশ্ন। rollout �ফরােল pending session clean-up হেব। প্রিত�ট ধােপর commit, চালােনা পরীক্ষা, device, ভাষা, প্রমাণ ও বািক সীমা handoff-এ িলখুন। 

**�ডেভলপােরর প্রথম প্রদশ�নী।** মাইক চাপুন → “বাত�ােক �জে�স কেরা ANC কী” → একই প্রশ্ন একবার �দখা যায় → উত্তর একবার �শানা যায় → “সূত্র পেড়া” → “পেরর প্রশ্ন কেরা” → ি�তীয় উত্তর → “থােমা”। এই পেথ অনাহূত confirmation বা ি�তীয় tap লাগেল �স�ট issue িহেসেব রাখুন। 

8 

PROHOR / BARTA 

## **০৯ • গ্রহণেযাগ�তার পরীক্ষা** 

এগুিল বাস্তবায়েনর পের চালােত হেব। প্রেত�ক সািরর evidence-এ input, actual action, chat POST count, turn count, audible/caption result, অিতিরক্ত tap count ও device িলখুন। 

|**পরীক্ষা**|**ইনপুট বা অব�া**|**পােসর প্রমাণ**|
|---|---|---|
|**T01**|Dashboard �থেক বাংলা explicit ask|স�ঠক route, �ঠক ১ POST, ১ প্রশ্ন, ১ উত্তর, ০ অিতিরক্ত tap|
|**T02**|বাত�ায় �থেক “Ask Barta what ANC means”|শুধু প্রেশ্নর payload যায়, �বােঝিন বা draft-only ফল আেস না|
|**T03**|“বাত�া �খােলা”, পের “শুধু িলেখ রােখা”|০ POST। “Send this draft” বলার পর ১ POST|
|**T04**|“�জে�স কেরা”, তারপর প্রশ্ন|১�ট �ছাট prompt; wake word বা Send ছাড়াই answer|
|**T05**|AAC headache→after delivery|�তির বাক� অক্ষত; followUpContext সহ নত�ন turn|
|**T06**|Mixed Banglish, বাংলা সংখ�া, দীঘ� িবরিত|কে�র �শষ অংশ হারায় না; final-এর আেগ ০ POST|
|**T07**|৩০১, ১২০০, ১২০১ অক্ষর|গ্রহণেযাগ� মূল প্রশ্ন অক্ষত; সীমা ছাড়ােল প্রশ্ন �ফরত, ০ silent<br>truncation|
|**T08**|পুেরােনা draft, একই final দুবার, remount|draft হারায় না; duplicate send/turn/audio শূন�|
|**T09**|“দুই নম্বর সূত্র”, অজানা ordinal|স�ঠক turn/citation; না থাকেল clarification; উভয় �ক্ষেত্র ০<br>POST|
|**T10**|“পেরর প্রস্তাবটা কেরা”, “আেগরটা পেড়া”|প্রথম�টেত ১ POST, ি�তীয়�টেত ০; স�ঠক turn �শানা যায়|
|**T11**|Night/quiet/readAloud off, TTS চলাকােল<br>stop|short/full, caption ও preference সম্মািনত; audio loop �নই|
|**T12**|doctor list full/storage blocked/duplicate|saved/full/unavailable যথাযথ; আংিশক batch count স�ঠক|
|**T13**|জরুির, সাধারণ worry, abstained, malformed<br>result|প্রিত�ট approved পথ আলাদা; ভ�ল reassurance ও বাস্তব কল<br>শূন�|
|**T14**|429/Retry-After, timeout, offline, model-off|অসত� success �নই; user retry-�ত এক�ট নত�ন �চষ্টা|
|**T15**|ছিব/িভিডও �খালা ও বন্ধ, pop-up িনিষদ্ধ|অনুেমািদত resource; বািহ�ক load �কবল অনুেরােধ; accessible<br>link িবকল্প|
|**T16**|tab hide, route leave, logout, আেগর late<br>result|mic track বন্ধ; পেরর account/session-এ পুেরােনা কথা বােজ না|
|**T17**|keyboard, multiline Enter, Send, local<br>dictation|manual behavior আেগর মেতা; disabled অব�ায় submit হয়<br>না|
|**T18**|বাংলা–English version, speaker/guide,<br>transcript|স�ঠক ভাষা; একসেঙ্গ এক�ট player; failed playback-এ caption<br>+ retry|
|**T19**|ভ�ল recognition “পা�ঠও না”; quoted<br>command|বািতল বা খসড়া; unintended send শূন�|
|**T20**|symbol undo/reorder, clear chat, new<br>question|স�ঠক scope বদলায়; history clear ও new question আলাদা|



9 

PROHOR / BARTA 

**বলা যােব ১০ • কখন বাত�া প্রস্তু** 

**দু�ট স্তের ফল িনন।** প্রথেম িনিদ�ষ্ট transcript িদেয় action ও API পরীক্ষা করুন। পের একই scenario মা আসেল �যভােব বলেবন �সভােব consented fictional voice clip ও বাস্তব �ফােন চালান। Android Chrome/TalkBack, iPhone Safari/VoiceOver ও desktop keyboard/screen reader-এ ফল আলাদা িলখুন। ধীের কথা বলা, Banglish, স্বল্প দৃ�ষ্ট, পটভূিমর শব্দ এবং মাঝপেথ থামার নমুনা রাখুন। প্রিত�ট device-এ প্রথম permission granted-এর পেরর tap গুনুন। বাস্তব ব�বহারকারীেক “কাজ�ট �শষ হেয়েছ কীভােব বুঝেলন?” �জে�স করুন। 

**পােসর িনয়ম।** T01–T05-এর সমিথ�ত device যাত্রায় প্রথম activation-এর পর অিতিরক্ত manual interaction শূন�। clear ask-এর জন� এক�টই POST এবং এক�টই দৃশ�মান turn। প্রশ্ন অসম্পূণ� বা দুই�ট িবকল্প সিত�ই িমেল �গেলই clarification। িনিদ�ষ্ট command-এর সাফল�, end-to-end spoken task success, প্রিত ভাষায় ভ�ল action ও প্রথম �াব� উত্তেরর সময় আলাদাভােব িদন। গড় িদেয় �কােনা ভাষা বা device-এর ব�থ�তা ঢাকেবন না। পূণ� hands-free কাজ না করা িডভাইেস সীমা�ট user-facing capability summary-�ত িলখুন। 

**�কাড যাচাইেয়র িভিত্ত।** বত�মান checkout-এ tests/unit/barta-chat-rate-limit.test.mjs, barta-dangersigns.test.mjs ও barta-care-graph.test.mjs চািলেয় ১৩/১৩ পাস পাওয়া �গেছ। বাস্তবায়েনর সময় npm run test:barta, npm run test:voice, তারপর প্রাসিঙ্গক Playwright suites এবং নত�ন T01–T20 চালান। existing tests/barta-composer-send.spec.ts, barta-conversation-flow.spec.ts, barta-pictures-entry.spec.ts, barta-audio.spec.ts, barta-learning-resources.spec.ts, barta-final-edition.spec.ts ও tests/prohorvoice*.spec.ts-এ সরাসির সম্পিক�ত coverage আেছ। CI passing এবং real-device recording দুই ধরেনর প্রমাণই সংরক্ষণ করুন। 

**আেগর Barta PDF-এর সে� সম্পক�।** এই release-এ B10 hands-free loop, B3 follow-up context, B5–B7 care handoff, T1 source trace ও B18 evaluation-এর ব�বহািরক অংশ আেছ। B1 semantic retrieval, B2 নত�ন grounded composer, নত�ন paid model, Graph RAG বা voice cloning core ask চালুর dependency নয়। ভিবষ�েত নত�ন Barta feature এেল তার UI callback, available state, voice alias, success evidence ও failure test একই action catalogue-এ �যাগ হেব। 

**�কািডং এেজন্টেক �দওয়ার কাজ।** “এই নিথর ০৮ অধ�ােয়র ধাপ ধের বত�মান checkout-এ Barta voice actions বাস্তবায়ন কেরা। প্রথেম T01–T04 িদেয় ask/draft পাথ�ক� প্রমাণ কেরা। manual submit এবং voice একই service ব�বহার করেব। source, option, audio ও save-এর ফল আসল UI state �থেক �নেব। B01–B18 এবং T01–T20-এর পােশ commit, test result ও device evidence িলখেব। code-only, browser-tested আর real-microphone-tested আলাদা জানােব।” 

**উৎস।** <u>লাইভ বাতা�</u> · পযােলািচত Barta �কাড� · ভেয়স controller ও handoff · বাতার API� <u>।</u> 

**প্রযু��গত �রফােরন্স।** <u>OpenRouter client tool calling</u> · OpenRouter limits ও error · �াউজাের on- <u>device recognition। দলীয় পটভূিম: PROHOR_02_Barta_Upgrade.pdf, PROHOR_09_Prohor_Voice.pdf ও</u> আেগর PROHOR_Voice_Assistant_Roadmap_BN.md। 

10 

PROHOR / BARTA 

